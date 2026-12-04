//! Commandes appelées par la coquille (et elle seule : voir capabilities/shell.json).

use serde::Deserialize;
use serde_json::{json, Value};
use tauri::{AppHandle, Manager, Runtime};
use tauri_plugin_opener::OpenerExt;

use crate::api::{self, ApiError, Req};
use crate::shell::{self, WEB};
use crate::state::{self, now_ms, AppState, Layout, LicenceInfo, Mark, OrgInfo, Snapshot};
use crate::tasks::{self, SyncReport};
use crate::updates;

type CmdResult<T> = Result<T, ApiError>;

#[tauri::command]
pub fn get_state<R: Runtime>(app: AppHandle<R>) -> Snapshot {
    state::snapshot(&app)
}

/// Vérifie qu'une adresse est bien un serveur trame joignable ; renvoie l'adresse normalisée.
#[tauri::command]
pub async fn check_server<R: Runtime>(app: AppHandle<R>, url: String) -> CmdResult<String> {
    let server = api::normalize_server_url(&url)?;
    let http = app.state::<AppState>().http.clone();
    api::ping(&http, &server).await.map_err(|e| {
        if e.status == 404 {
            ApiError::new(404, "pas_trame", "Ce serveur ne propose pas l'application de bureau trame. Vérifiez l'adresse.")
        } else {
            e
        }
    })?;
    Ok(server)
}

/// Sonde immédiate du réseau (bouton « Réessayer », démarrage).
#[tauri::command]
pub async fn check_connectivity<R: Runtime>(app: AppHandle<R>) -> bool {
    tasks::check_connectivity(&app).await
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivateArgs {
    pub server_url: String,
    pub key: String,
    /// Nom du poste : celui du système par défaut.
    #[serde(default)]
    pub device_name: Option<String>,
    #[serde(default)]
    pub organization: Option<Value>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginArgs {
    pub server_url: String,
    pub email: String,
    pub password: String,
    #[serde(default)]
    pub organization_id: Option<String>,
}

#[derive(Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginResult {
    pub snapshot: Snapshot,
    /// Chemin à usage unique qui ouvre le back-office déjà connecté.
    pub handoff: Option<String>,
}

fn mask_key(key: &str) -> String {
    let parts: Vec<&str> = key.split('-').collect();
    if parts.len() == 4 {
        format!("{}-{}-••••-{}", parts[0], parts[1], parts[3])
    } else {
        "••••".into()
    }
}

/// Nom du poste : celui choisi, sinon le nom réseau de l'ordinateur.
fn device_name_or_system<R: Runtime>(app: &AppHandle<R>, name: Option<&str>) -> String {
    let n = name.map(str::trim).unwrap_or_default();
    if n.is_empty() {
        app.state::<AppState>().device.hostname.clone()
    } else {
        n.chars().take(120).collect()
    }
}

/// Enregistre le résultat d'une activation (clé ou connexion) : jeton, espace, licence.
fn store_activation<R: Runtime>(app: &AppHandle<R>, server: &str, res: &Value, device_name: String, key_fallback: &str) -> CmdResult<()> {
    let state = app.state::<AppState>();
    let token = res
        .get("token")
        .and_then(|t| t.as_str())
        .ok_or_else(|| ApiError::new(500, "reponse_inattendue", "Le serveur n'a pas renvoyé de jeton de poste."))?;
    let org: Option<OrgInfo> = res.get("organization").and_then(|o| serde_json::from_value(o.clone()).ok());
    let licence: Option<LicenceInfo> = res.get("licence").and_then(|l| serde_json::from_value(l.clone()).ok());
    let key = res
        .get("key")
        .and_then(|k| k.as_str())
        .map(String::from)
        .unwrap_or_else(|| key_fallback.trim().to_uppercase());

    let server_changed = {
        let mut c = state.config.lock().unwrap();
        let changed = c.server_url.as_deref() != Some(server);
        c.server_url = Some(server.to_string());
        c.device_token = Some(token.to_string());
        c.key_hint = Some(mask_key(&key));
        c.device_name = Some(device_name);
        c.org = org.clone();
        c.licence = licence;
        c.activated_at_ms = Some(now_ms());
        c.licence_status = "actif".into();
        c.licence_message = None;
        c.last_check_ms = Some(now_ms());
        c.last_check_ok_ms = Some(now_ms());
        changed
    };
    if server_changed {
        shell::close_web(app);
        let mut o = state.offline.lock().unwrap();
        o.pack = None;
        o.pack_fetched_ms = None;
    }
    state.online.store(true, std::sync::atomic::Ordering::SeqCst);
    state.online_known.store(true, std::sync::atomic::Ordering::SeqCst);
    state::save_config(app);
    state::save_offline(app);
    state::emit_state(app);
    if let Some(o) = org {
        tasks::notify(app, "trame — poste activé", &format!("Ce poste est rattaché à l'espace « {} ».", o.name));
    }
    Ok(())
}

/// Active le poste avec une clé : POST /api/desktop/activate.
#[tauri::command]
pub async fn activate<R: Runtime>(app: AppHandle<R>, args: ActivateArgs) -> CmdResult<Snapshot> {
    let server = api::normalize_server_url(&args.server_url)?;
    let device_name = device_name_or_system(&app, args.device_name.as_deref());
    let state = app.state::<AppState>();
    let mut body = json!({
        "key": args.key.trim(),
        "deviceId": state.device.id,
        "deviceName": device_name,
        "os": state.device.os,
        "appVersion": state.device.app_version,
    });
    if let Some(org) = args.organization {
        body["organization"] = org;
    }
    let res = api::send(&state.http, Req::post(api::join(&server, "/api/desktop/activate"), body)).await?;
    store_activation(&app, &server, &res, device_name, &args.key)?;
    Ok(state::snapshot(&app))
}

/// Première connexion avec un compte trame : POST /api/desktop/login. Le serveur trouve la licence
/// de l'espace, active le poste et renvoie un code qui ouvre le back-office déjà connecté.
/// Le mot de passe n'est jamais enregistré sur le poste.
#[tauri::command]
pub async fn login<R: Runtime>(app: AppHandle<R>, args: LoginArgs) -> CmdResult<LoginResult> {
    let server = api::normalize_server_url(&args.server_url)?;
    let device_name = device_name_or_system(&app, None);
    let state = app.state::<AppState>();
    let mut body = json!({
        "email": args.email.trim(),
        "password": args.password,
        "deviceId": state.device.id,
        "deviceName": device_name,
        "os": state.device.os,
        "appVersion": state.device.app_version,
    });
    if let Some(id) = args.organization_id.filter(|s| !s.trim().is_empty()) {
        body["organizationId"] = json!(id);
    }
    let res = api::send(&state.http, Req::post(api::join(&server, "/api/desktop/login"), body)).await?;
    store_activation(&app, &server, &res, device_name, "")?;
    let handoff = res.get("handoff").and_then(|h| h.as_str()).filter(|h| h.starts_with("/api/desktop/session?")).map(String::from);
    Ok(LoginResult { snapshot: state::snapshot(&app), handoff })
}

/// Ouvre le back-office (mode Bar) sur `path` (par défaut `/app`).
#[tauri::command]
pub async fn open_backoffice<R: Runtime>(app: AppHandle<R>, path: Option<String>) -> CmdResult<()> {
    {
        let c = app.state::<AppState>().config.lock().unwrap().clone();
        if !c.activated() {
            return Err(ApiError::new(403, "non_active", "Activez ce poste avant d'ouvrir le back-office."));
        }
        if c.blocked() {
            return Err(ApiError::new(403, "poste_bloque", c.licence_message.unwrap_or_else(|| "Ce poste n'est plus autorisé.".into())));
        }
    }
    let state = app.state::<AppState>();
    let existing = app.get_webview(WEB);
    let stale = state.web_stale.swap(false, std::sync::atomic::Ordering::SeqCst);
    match (&existing, &path) {
        (Some(web), None) if stale => {
            // Une page chargée pendant la coupure affiche une erreur : on la recharge.
            web.reload()?;
        }
        (Some(_), None) => {}
        _ => {
            let url = shell::server_url_for(&app, path.as_deref().unwrap_or("/app"))
                .ok_or_else(|| ApiError::new(400, "adresse_invalide", "Adresse du serveur invalide."))?;
            shell::open_web(&app, url)?;
        }
    }
    shell::set_layout(&app, Layout::Bar);
    state::emit_state(&app);
    Ok(())
}

/// Affiche la coquille en plein écran (hors ligne, paramètres) ; le back-office reste chargé en arrière-plan.
#[tauri::command]
pub fn show_panel<R: Runtime>(app: AppHandle<R>) {
    shell::set_layout(&app, Layout::Full);
    state::emit_state(&app);
}

/// Actions sur le back-office depuis la barre de titre.
#[tauri::command]
pub fn web_action<R: Runtime>(app: AppHandle<R>, action: String) -> CmdResult<()> {
    let Some(web) = app.get_webview(WEB) else {
        return Err(ApiError::new(409, "back_office_ferme", "Le back-office n'est pas ouvert."));
    };
    match action.as_str() {
        "reload" => web.reload()?,
        "back" => web.eval("history.back()")?,
        "forward" => web.eval("history.forward()")?,
        "search" => {
            web.set_focus()?;
            // Ouvre la recherche du back-office (même raccourci que dans le navigateur).
            web.eval(
                "(function(){var o={key:'k',code:'KeyK',keyCode:75,ctrlKey:true,bubbles:true,cancelable:true};\
                 var t=document.activeElement||document.body;t.dispatchEvent(new KeyboardEvent('keydown',o));})()",
            )?;
        }
        "focus" => web.set_focus()?,
        _ => return Err(ApiError::new(400, "action_inconnue", "Action inconnue.")),
    }
    Ok(())
}

#[tauri::command]
pub async fn check_licence<R: Runtime>(app: AppHandle<R>) -> CmdResult<Snapshot> {
    tasks::check_licence(&app).await?;
    Ok(state::snapshot(&app))
}

#[tauri::command]
pub async fn refresh_pack<R: Runtime>(app: AppHandle<R>) -> CmdResult<state::PackSummary> {
    tasks::refresh_pack(&app).await
}

/// Pack hors ligne complet + émargements saisis sur le poste.
#[tauri::command]
pub fn get_offline_data<R: Runtime>(app: AppHandle<R>) -> Value {
    let o = app.state::<AppState>().offline.lock().unwrap().clone();
    json!({
        "pack": o.pack.map(|mut p| { if let Some(m) = p.as_object_mut() { m.remove("packToken"); } p }),
        "fetchedMs": o.pack_fetched_ms,
        "marks": o.marks.values().collect::<Vec<&Mark>>(),
        "lastSyncMs": o.last_sync_ms,
        "lastSyncMessage": o.last_sync_message,
    })
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MarkArgs {
    pub client_id: String,
    pub course_id: String,
    pub learner_id: String,
    pub status: String,
    pub signed_at: String,
    #[serde(default)]
    pub justification: Option<String>,
}

/// Enregistre localement un émargement (file d'attente), puis tente l'envoi si le réseau est là.
#[tauri::command]
pub async fn mark_attendance<R: Runtime>(app: AppHandle<R>, args: MarkArgs) -> CmdResult<Snapshot> {
    if !matches!(args.status.as_str(), "present" | "absent" | "retard" | "excuse") {
        return Err(ApiError::new(400, "statut_invalide", "Statut d'émargement invalide."));
    }
    let state = app.state::<AppState>();
    {
        let mut o = state.offline.lock().unwrap();
        let known = o
            .pack
            .as_ref()
            .and_then(|p| p.get("courses"))
            .and_then(|c| c.as_array())
            .map(|cs| {
                cs.iter().any(|c| {
                    c.get("id").and_then(|i| i.as_str()) == Some(args.course_id.as_str())
                        && c.get("learnerIds")
                            .and_then(|l| l.as_array())
                            .map(|l| l.iter().any(|x| x.as_str() == Some(args.learner_id.as_str())))
                            .unwrap_or(false)
                })
            })
            .unwrap_or(false);
        if !known {
            return Err(ApiError::new(404, "hors_pack", "Ce cours ou cet apprenant ne fait pas partie du pack hors ligne."));
        }
        let key = format!("{}|{}", args.course_id, args.learner_id);
        o.marks.insert(
            key,
            Mark {
                client_id: args.client_id,
                course_id: args.course_id,
                learner_id: args.learner_id,
                status: args.status,
                signed_at: args.signed_at,
                justification: args.justification.filter(|j| !j.trim().is_empty()),
                state: "pending".into(),
                message: None,
            },
        );
    }
    state::save_offline(&app);
    state::emit_state(&app);
    if state.is_online() {
        let a = app.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(std::time::Duration::from_secs(3)).await;
            let _ = tasks::sync_now(&a, false).await;
        });
    }
    Ok(state::snapshot(&app))
}

#[tauri::command]
pub async fn sync_now<R: Runtime>(app: AppHandle<R>) -> CmdResult<SyncReport> {
    if !tasks::check_connectivity(&app).await {
        return Err(ApiError::new(0, "reseau", "Toujours hors ligne : les émargements restent en attente sur ce poste."));
    }
    tasks::sync_now(&app, false).await
}

/// Efface les émargements refusés par le serveur (après lecture du motif).
#[tauri::command]
pub fn clear_rejected<R: Runtime>(app: AppHandle<R>) -> Snapshot {
    app.state::<AppState>().offline.lock().unwrap().marks.retain(|_, m| m.state != "rejected");
    state::save_offline(&app);
    state::emit_state(&app);
    state::snapshot(&app)
}

/// Désactive le poste localement : oublie le jeton, la session web et le pack.
/// Les émargements en attente sont conservés sauf si `discard_pending` est vrai.
#[tauri::command]
pub fn reset_device<R: Runtime>(app: AppHandle<R>, discard_pending: bool) -> CmdResult<Snapshot> {
    let state = app.state::<AppState>();
    let pending = state.offline.lock().unwrap().pending();
    if pending > 0 && !discard_pending {
        return Err(ApiError::new(
            409,
            "emargements_en_attente",
            format!("{pending} émargement(s) ne sont pas encore synchronisés. Synchronisez-les avant de désactiver ce poste."),
        ));
    }
    shell::close_web(&app);
    {
        let mut c = state.config.lock().unwrap();
        let fallback = c.fallback_device_id.take();
        // Les réglages de mise à jour appartiennent à l'ordinateur, pas à la licence : on les garde.
        let (auto_update, last_check, cache) = (c.auto_update, c.update_last_check_ms, c.update_cache.take());
        *c = state::Config::default();
        c.fallback_device_id = fallback;
        c.auto_update = auto_update;
        c.update_last_check_ms = last_check;
        c.update_cache = cache;
    }
    *state.offline.lock().unwrap() = state::OfflineData::default();
    *state.web_session.lock().unwrap() = None;
    *state.seen_notifications.lock().unwrap() = None;
    state::save_config(&app);
    state::save_offline(&app);
    shell::set_layout(&app, Layout::Full);
    state::emit_state(&app);
    Ok(state::snapshot(&app))
}

/// Ouvre un lien dans le navigateur par défaut (aide, support).
#[tauri::command]
pub fn open_external<R: Runtime>(app: AppHandle<R>, url: String) -> CmdResult<()> {
    let ok = url.starts_with("https://") || url.starts_with("mailto:");
    if !ok {
        return Err(ApiError::new(400, "lien_refuse", "Lien non autorisé."));
    }
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| ApiError::new(500, "ouverture_impossible", format!("Impossible d'ouvrir le lien : {e}")))
}

/* ------------------------------------------------------------------ */
/* Mises à jour (voir updates.rs)                                       */
/* ------------------------------------------------------------------ */

/// « Rechercher des mises à jour » (paramètres).
#[tauri::command]
pub async fn check_update<R: Runtime>(app: AppHandle<R>) -> CmdResult<updates::UpdateInfo> {
    updates::check(&app, updates::Origin::Manual).await
}

/// « Installer et redémarrer ». `force` : installer malgré des émargements non synchronisés
/// (ils restent enregistrés sur le poste et partiront après le redémarrage).
#[tauri::command]
pub async fn install_update<R: Runtime>(app: AppHandle<R>, force: bool) -> CmdResult<()> {
    updates::install_now(&app, force).await
}

/// Option « Installer automatiquement les mises à jour ».
#[tauri::command]
pub fn set_auto_update<R: Runtime>(app: AppHandle<R>, enabled: bool) -> Snapshot {
    updates::set_auto(&app, enabled);
    state::snapshot(&app)
}

/// Hauteur du bandeau affiché sous la barre de titre (mode « barre ») : le back-office descend d'autant.
#[tauri::command]
pub fn set_banner<R: Runtime>(app: AppHandle<R>, height: u32) {
    let h = height.min(320);
    let prev = app.state::<AppState>().banner_px.swap(h, std::sync::atomic::Ordering::SeqCst);
    if prev != h {
        shell::apply_layout(&app);
    }
}

/// Réduit dans la zone de notification (bouton fermer de la barre de titre).
#[tauri::command]
pub fn hide_to_tray<R: Runtime>(app: AppHandle<R>) {
    crate::hide_main(&app);
}

#[tauri::command]
pub fn quit_app<R: Runtime>(app: AppHandle<R>) {
    app.exit(0);
}

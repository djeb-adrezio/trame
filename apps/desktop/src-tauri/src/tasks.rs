//! Tâches de fond : connectivité, licence (heartbeat), pack hors ligne, synchronisation,
//! session web et notifications du back-office.

use std::collections::HashSet;
use std::sync::atomic::Ordering;
use std::time::Duration;

use serde::Serialize;
use serde_json::{json, Value};
use tauri::{AppHandle, Manager, Runtime, Url};
use tauri_plugin_notification::NotificationExt;

use crate::api::{self, ApiError, Req};
use crate::shell::{self, WEB};
use crate::state::{self, now_ms, AppState, Layout, LicenceInfo, OrgInfo};

/// Contrôle de licence : toutes les 30 minutes (le serveur peut proposer une autre cadence).
const HEARTBEAT_EVERY: Duration = Duration::from_secs(30 * 60);
/// Sans contrôle réussi pendant 30 jours, le poste doit se reconnecter.
const OFFLINE_GRACE_MS: u64 = 30 * 24 * 3600 * 1000;
/// Pack hors ligne : rafraîchi au plus toutes les 15 minutes, conservé 3 jours de cours.
const PACK_MIN_INTERVAL_MS: u64 = 15 * 60 * 1000;
const PACK_DAYS: u8 = 3;

pub fn notify<R: Runtime>(app: &AppHandle<R>, title: &str, body: &str) {
    if let Err(e) = app.notification().builder().title(title).body(body).show() {
        log::warn!("notification impossible : {e}");
    }
}

fn server_and_token<R: Runtime>(app: &AppHandle<R>) -> Option<(String, String)> {
    let c = app.state::<AppState>().config.lock().unwrap().clone();
    Some((c.server_url?, c.device_token?))
}

pub fn start<R: Runtime>(app: &AppHandle<R>) {
    let a = app.clone();
    tauri::async_runtime::spawn(async move { connectivity_loop(a).await });
    let a = app.clone();
    tauri::async_runtime::spawn(async move { licence_loop(a).await });
    let a = app.clone();
    tauri::async_runtime::spawn(async move { session_loop(a).await });
    let a = app.clone();
    tauri::async_runtime::spawn(async move { sync_loop(a).await });
}

/* ------------------------------------------------------------------ */
/* Connectivité                                                        */
/* ------------------------------------------------------------------ */

async fn connectivity_loop<R: Runtime>(app: AppHandle<R>) {
    loop {
        let online = check_connectivity(&app).await;
        let wait = if online { 20 } else { 8 };
        tokio::time::sleep(Duration::from_secs(wait)).await;
    }
}

/// Sonde le serveur et publie le changement d'état (notification, synchronisation au retour).
pub async fn check_connectivity<R: Runtime>(app: &AppHandle<R>) -> bool {
    let state = app.state::<AppState>();
    let server = state.config.lock().unwrap().server_url.clone();
    let Some(server) = server else {
        return false;
    };
    let online = api::ping(&state.http, &server).await.is_ok();
    let was = state.online.swap(online, Ordering::SeqCst);
    let known = state.online_known.swap(true, Ordering::SeqCst);
    if was != online || !known {
        state::emit_state(app);
        if online && known {
            crate::updates::on_network_back(app);
        }
        if known && state.config.lock().unwrap().activated() {
            if online {
                let pending = state.offline.lock().unwrap().pending();
                let body = if pending > 0 {
                    format!("Connexion rétablie. Synchronisation de {pending} émargement{} en cours…", if pending > 1 { "s" } else { "" })
                } else {
                    "Connexion rétablie. Le back-office est de nouveau disponible.".to_string()
                };
                notify(app, "trame — de nouveau en ligne", &body);
                let a = app.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = sync_now(&a, true).await;
                    let _ = check_licence(&a).await;
                    refresh_session(&a, false).await;
                });
            } else {
                state.web_stale.store(true, Ordering::SeqCst);
                notify(
                    app,
                    "trame — hors ligne",
                    "Connexion au serveur perdue. L'émargement hors ligne reste disponible (Ctrl+Maj+E).",
                );
            }
        }
    }
    online
}

/* ------------------------------------------------------------------ */
/* Licence                                                             */
/* ------------------------------------------------------------------ */

async fn licence_loop<R: Runtime>(app: AppHandle<R>) {
    tokio::time::sleep(Duration::from_secs(4)).await;
    loop {
        let _ = check_licence(&app).await;
        tokio::time::sleep(HEARTBEAT_EVERY).await;
    }
}

fn apply_blocked_state<R: Runtime>(app: &AppHandle<R>, status: &str, message: Option<String>, notify_user: bool) {
    let state = app.state::<AppState>();
    let changed = {
        let mut c = state.config.lock().unwrap();
        let changed = c.licence_status != status;
        c.licence_status = status.to_string();
        c.licence_message = message.clone();
        changed
    };
    state::save_config(app);
    if status != "actif" {
        shell::set_layout(app, Layout::Full);
        if changed && notify_user {
            notify(
                app,
                "trame — licence",
                message.as_deref().unwrap_or("Ce poste n'est plus autorisé à utiliser trame."),
            );
        }
    }
    state::emit_state(app);
}

/// Heartbeat : met à jour `lastSeenAt` côté serveur et applique le statut renvoyé.
pub async fn check_licence<R: Runtime>(app: &AppHandle<R>) -> Result<String, ApiError> {
    let Some((server, token)) = server_and_token(app) else {
        return Err(ApiError::new(0, "non_active", "Ce poste n'est pas encore activé."));
    };
    let state = app.state::<AppState>();
    let device_name = state.config.lock().unwrap().device_name.clone();
    let body = api::heartbeat_body(&state.device.app_version, device_name.as_deref(), &state.device.os);
    let res = api::send(&state.http, Req::post(api::join(&server, "/api/desktop/heartbeat"), body).token(Some(&token))).await;
    let now = now_ms();
    match res {
        Ok(v) => {
            let status = v.get("status").and_then(|s| s.as_str()).unwrap_or("actif").to_string();
            let message = v.get("message").and_then(|s| s.as_str()).map(String::from);
            {
                let mut c = state.config.lock().unwrap();
                c.last_check_ms = Some(now);
                c.last_check_ok_ms = Some(now);
                if let Some(o) = v.get("organization").and_then(|o| serde_json::from_value::<OrgInfo>(o.clone()).ok()) {
                    c.org = Some(o);
                }
                if let Some(l) = v.get("licence") {
                    let mut info = c.licence.clone().unwrap_or_default();
                    if let Ok(fresh) = serde_json::from_value::<LicenceInfo>(l.clone()) {
                        info.plan = fresh.plan;
                        info.plan_label = fresh.plan_label;
                        info.expires_at = fresh.expires_at;
                    }
                    c.licence = Some(info);
                }
            }
            state.online.store(true, Ordering::SeqCst);
            apply_blocked_state(app, &status, if status == "actif" { None } else { message }, true);
            Ok(status)
        }
        Err(e) if e.status == 401 || e.code == "jeton_invalide" => {
            state.config.lock().unwrap().last_check_ms = Some(now);
            apply_blocked_state(app, "revoque", Some(e.message.clone()), true);
            Ok("revoque".into())
        }
        Err(e) => {
            // Réseau indisponible : on tolère, sauf au-delà du délai de grâce.
            let last_ok = {
                let mut c = state.config.lock().unwrap();
                c.last_check_ms = Some(now);
                c.last_check_ok_ms.or(c.activated_at_ms).unwrap_or(now)
            };
            if now.saturating_sub(last_ok) > OFFLINE_GRACE_MS {
                apply_blocked_state(
                    app,
                    "verification_requise",
                    Some("La licence de ce poste n'a pas pu être vérifiée depuis 30 jours. Connectez ce poste à internet pour continuer.".into()),
                    true,
                );
            } else {
                state::save_config(app);
                state::emit_state(app);
            }
            Err(e)
        }
    }
}

/* ------------------------------------------------------------------ */
/* Session web (cookies de la webview) et notifications du back-office */
/* ------------------------------------------------------------------ */

/// En-tête `Cookie` de la session web, lu dans le magasin de cookies de la webview du back-office.
/// À appeler hors du fil principal (risque d'interblocage WebView2).
fn web_cookies<R: Runtime>(app: &AppHandle<R>, server: &str) -> Option<String> {
    let web = app.get_webview(WEB)?;
    let url = Url::parse(server).ok()?;
    let cookies = web.cookies_for_url(url).ok()?;
    if cookies.is_empty() {
        return None;
    }
    Some(
        cookies
            .iter()
            .map(|c| format!("{}={}", c.name(), c.value()))
            .collect::<Vec<_>>()
            .join("; "),
    )
}

async fn session_loop<R: Runtime>(app: AppHandle<R>) {
    tokio::time::sleep(Duration::from_secs(8)).await;
    loop {
        refresh_session(&app, false).await;
        tokio::time::sleep(Duration::from_secs(60)).await;
    }
}

pub fn spawn_session_refresh<R: Runtime>(app: &AppHandle<R>, page_load: bool) {
    let a = app.clone();
    tauri::async_runtime::spawn(async move {
        // laisse le temps aux cookies de la page d'être posés
        tokio::time::sleep(Duration::from_millis(800)).await;
        refresh_session(&a, page_load).await;
    });
}

/// Relit l'utilisateur connecté (`/api/v1/me`), relaie les nouvelles notifications
/// et prépare le pack hors ligne si besoin.
pub async fn refresh_session<R: Runtime>(app: &AppHandle<R>, page_load: bool) {
    let state = app.state::<AppState>();
    if !state.is_online() || state.config.lock().unwrap().blocked() {
        return;
    }
    let Some(server) = state.config.lock().unwrap().server_url.clone() else { return };
    let Some(cookies) = web_cookies(app, &server) else {
        set_session(app, None);
        return;
    };
    let me = api::send(&state.http, Req::get(api::join(&server, "/api/v1/me")).cookies(Some(cookies.clone()))).await;
    let me = match me {
        Ok(v) => v,
        Err(e) if e.status == 401 || e.status == 403 => {
            set_session(app, None);
            return;
        }
        Err(_) => return,
    };
    let session = json!({
        "userName": me.pointer("/user/name"),
        "initials": me.pointer("/user/initials"),
        "email": me.pointer("/user/email"),
        "role": me.get("role"),
        "roleLabel": me.get("roleLabel"),
        "orgName": me.pointer("/org/name"),
        "orgId": me.pointer("/org/id"),
        "unreadNotifications": me.get("unreadNotifications"),
        "unreadMessages": me.get("unreadMessages"),
    });
    set_session(app, Some(session));

    let unread = me.get("unreadNotifications").and_then(|v| v.as_u64()).unwrap_or(0);
    relay_notifications(app, &server, &cookies, unread).await;

    let role = me.get("role").and_then(|v| v.as_str()).unwrap_or_default();
    let can_take_attendance = role == "formateur" || matches!(role, "owner" | "direction" | "pedagogie" | "relations_entreprises" | "scolarite" | "qualite" | "handicap");
    if can_take_attendance {
        let last = state.last_pack_attempt_ms.load(Ordering::SeqCst);
        let fetched = state.offline.lock().unwrap().pack_fetched_ms.unwrap_or(0);
        let now = now_ms();
        let stale = now.saturating_sub(fetched) > PACK_MIN_INTERVAL_MS;
        let throttled = now.saturating_sub(last) < if page_load { 2 * 60 * 1000 } else { PACK_MIN_INTERVAL_MS };
        if stale && !throttled {
            let _ = refresh_pack(app).await;
        }
    }
}

fn set_session<R: Runtime>(app: &AppHandle<R>, session: Option<Value>) {
    let state = app.state::<AppState>();
    let changed = {
        let mut s = state.web_session.lock().unwrap();
        let changed = *s != session;
        *s = session;
        changed
    };
    if changed {
        state::emit_state(app);
    }
}

async fn relay_notifications<R: Runtime>(app: &AppHandle<R>, server: &str, cookies: &str, unread: u64) {
    let state = app.state::<AppState>();
    let first_run = state.seen_notifications.lock().unwrap().is_none();
    if !first_run && unread == 0 {
        return;
    }
    let Ok(v) = api::send(&state.http, Req::get(api::join(server, "/api/v1/notifications")).cookies(Some(cookies.to_string()))).await else {
        return;
    };
    let items = v.get("items").and_then(|i| i.as_array()).cloned().unwrap_or_default();
    let unread_items: Vec<&Value> = items.iter().filter(|i| i.get("read").and_then(|r| r.as_bool()) == Some(false)).collect();
    let mut fresh = Vec::new();
    {
        let mut seen = state.seen_notifications.lock().unwrap();
        let set = seen.get_or_insert_with(HashSet::new);
        for item in &unread_items {
            if let Some(id) = item.get("id").and_then(|i| i.as_str()) {
                if set.insert(id.to_string()) && !first_run {
                    fresh.push((*item).clone());
                }
            }
        }
    }
    match fresh.len() {
        0 => {}
        1..=3 => {
            for n in fresh {
                let title = n.get("title").and_then(|t| t.as_str()).unwrap_or("Nouvelle notification");
                let body = n.get("body").and_then(|t| t.as_str()).unwrap_or("");
                notify(app, title, body);
            }
        }
        k => notify(app, "trame", &format!("{k} nouvelles notifications dans le back-office.")),
    }
}

/* ------------------------------------------------------------------ */
/* Pack hors ligne                                                     */
/* ------------------------------------------------------------------ */

pub async fn refresh_pack<R: Runtime>(app: &AppHandle<R>) -> Result<state::PackSummary, ApiError> {
    let state = app.state::<AppState>();
    state.last_pack_attempt_ms.store(now_ms(), Ordering::SeqCst);
    let Some((server, token)) = server_and_token(app) else {
        return Err(ApiError::new(0, "non_active", "Ce poste n'est pas encore activé."));
    };
    let cookies = web_cookies(app, &server).ok_or_else(|| {
        ApiError::new(401, "non_connecte", "Ouvrez le back-office et connectez-vous pour préparer l'émargement hors ligne.")
    })?;
    let url = api::join(&server, &format!("/api/desktop/offline-pack?jours={PACK_DAYS}"));
    let pack = api::send(&state.http, Req::get(url).token(Some(&token)).cookies(Some(cookies))).await?;
    let summary = {
        let mut o = state.offline.lock().unwrap();
        o.pack = Some(pack);
        o.pack_fetched_ms = Some(now_ms());
        // Les saisies déjà synchronisées sont désormais dans le pack (données du serveur).
        o.marks.retain(|_, m| m.state != "synced");
        state::pack_summary(&o)
    };
    state::save_offline(app);
    state::emit_state(app);
    summary.ok_or_else(|| ApiError::new(500, "pack_vide", "Pack hors ligne vide."))
}

/* ------------------------------------------------------------------ */
/* Synchronisation des émargements                                     */
/* ------------------------------------------------------------------ */

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncReport {
    pub sent: usize,
    pub synced: usize,
    pub rejected: usize,
    pub pending: usize,
    pub message: String,
}

async fn sync_loop<R: Runtime>(app: AppHandle<R>) {
    tokio::time::sleep(Duration::from_secs(10)).await;
    loop {
        let pending = app.state::<AppState>().offline.lock().unwrap().pending();
        let blocked = app.state::<AppState>().config.lock().unwrap().blocked();
        if pending > 0 && !blocked && app.state::<AppState>().is_online() {
            let _ = sync_now(&app, true).await;
        }
        tokio::time::sleep(Duration::from_secs(60)).await;
    }
}

pub async fn sync_now<R: Runtime>(app: &AppHandle<R>, automatic: bool) -> Result<SyncReport, ApiError> {
    let state = app.state::<AppState>();
    let Ok(_guard) = state.sync_lock.try_lock() else {
        return Err(ApiError::new(409, "sync_en_cours", "Une synchronisation est déjà en cours."));
    };
    let Some((server, token)) = server_and_token(app) else {
        return Err(ApiError::new(0, "non_active", "Ce poste n'est pas encore activé."));
    };
    let (records, pack_token) = {
        let o = state.offline.lock().unwrap();
        let records: Vec<Value> = o
            .marks
            .values()
            .filter(|m| m.state == "pending")
            .map(|m| {
                let mut r = json!({
                    "clientId": m.client_id, "courseId": m.course_id, "learnerId": m.learner_id,
                    "status": m.status, "signedAt": m.signed_at, "method": "manuel",
                });
                if let Some(j) = &m.justification {
                    r["justification"] = json!(j);
                }
                r
            })
            .collect();
        let pack_token = o.pack.as_ref().and_then(|p| p.get("packToken")).and_then(|t| t.as_str()).map(String::from);
        (records, pack_token)
    };
    if records.is_empty() {
        return Ok(SyncReport { sent: 0, synced: 0, rejected: 0, pending: 0, message: "Rien à synchroniser.".into() });
    }
    let Some(pack_token) = pack_token else {
        return Err(ApiError::new(400, "pack_absent", "Aucun pack hors ligne : impossible de synchroniser."));
    };

    let sent = records.len();
    let mut synced = 0usize;
    let mut rejected = 0usize;
    let mut all_records = records;
    // Le serveur accepte 1 000 lignes par envoi.
    while !all_records.is_empty() {
        let chunk: Vec<Value> = all_records.drain(..all_records.len().min(500)).collect();
        let body = json!({ "packToken": pack_token, "records": chunk });
        match api::send(&state.http, Req::post(api::join(&server, "/api/desktop/sync"), body).token(Some(&token))).await {
            Ok(v) => {
                let results = v.get("results").and_then(|r| r.as_array()).cloned().unwrap_or_default();
                let mut o = state.offline.lock().unwrap();
                for r in results {
                    let Some(cid) = r.get("clientId").and_then(|c| c.as_str()) else { continue };
                    let outcome = r.get("result").and_then(|c| c.as_str()).unwrap_or("");
                    let message = r.get("message").and_then(|c| c.as_str()).map(String::from);
                    if let Some(m) = o.marks.values_mut().find(|m| m.client_id == cid) {
                        if outcome == "rejete" {
                            m.state = "rejected".into();
                            rejected += 1;
                        } else {
                            m.state = "synced".into();
                            synced += 1;
                        }
                        m.message = message;
                    }
                }
            }
            Err(e) if e.code == "pack_expire" || e.code == "pack_invalide" || e.code == "pack_autre_poste" => {
                let mut o = state.offline.lock().unwrap();
                for m in o.marks.values_mut().filter(|m| m.state == "pending") {
                    m.state = "rejected".into();
                    m.message = Some(e.message.clone());
                    rejected += 1;
                }
                break;
            }
            Err(e) if e.code.starts_with("poste_") => {
                let status = e.code.trim_start_matches("poste_").to_string();
                apply_blocked_state(app, &status, Some(e.message.clone()), true);
                return Err(e);
            }
            Err(e) => {
                let mut o = state.offline.lock().unwrap();
                o.last_sync_message = Some(format!("Échec de la synchronisation : {}", e.message));
                drop(o);
                state::save_offline(app);
                state::emit_state(app);
                return Err(e);
            }
        }
    }

    let pending = {
        let mut o = state.offline.lock().unwrap();
        o.last_sync_ms = Some(now_ms());
        let mut msg = format!("{synced} émargement{} synchronisé{}", if synced > 1 { "s" } else { "" }, if synced > 1 { "s" } else { "" });
        if rejected > 0 {
            msg.push_str(&format!(", {rejected} refusé{} par le serveur", if rejected > 1 { "s" } else { "" }));
        }
        msg.push('.');
        o.last_sync_message = Some(msg);
        o.pending()
    };
    state::save_offline(app);
    state::emit_state(app);

    let message = state.offline.lock().unwrap().last_sync_message.clone().unwrap_or_default();
    if automatic && (synced > 0 || rejected > 0) {
        notify(app, "trame — émargement synchronisé", &message);
    }
    Ok(SyncReport { sent, synced, rejected, pending, message })
}

//! Mises à jour automatiques (plugin officiel `updater`).
//!
//! - Manifeste : `latest.json` de la dernière release GitHub (voir `plugins.updater` dans
//!   tauri.conf.json et le workflow `.github/workflows/bureau.yml`).
//! - Chaque archive est signée (minisign) ; la clé publique est embarquée dans l'application :
//!   une archive dont la signature ne correspond pas est refusée, rien n'est installé.
//! - Recherche silencieuse quelques secondes après le démarrage, puis toutes les 6 heures et au
//!   retour du réseau ; recherche manuelle depuis les paramètres ou le menu de l'icône.
//! - Mode manuel (par défaut) : bandeau « La version X est disponible » dans la coquille, puis
//!   téléchargement avec progression, installation et relance sur demande.
//! - Mode automatique : téléchargement en arrière-plan, installation à la fermeture de trame ou au
//!   prochain démarrage, sans interrompre l'utilisateur.
//! - Jamais d'installation automatique tant que des émargements hors ligne attendent d'être
//!   synchronisés (ils sont conservés sur le disque, mais on préfère les envoyer d'abord).

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager, Runtime};
use tauri_plugin_updater::{Error as UpdaterError, Update, UpdaterExt};

use crate::api::ApiError;
use crate::state::{self, now_ms, AppState};
use crate::tasks::notify;

/// Recherche périodique.
const CHECK_EVERY: Duration = Duration::from_secs(6 * 3600);
/// Délai avant la première recherche (laisser l'application s'ouvrir tranquillement).
const FIRST_CHECK_DELAY: Duration = Duration::from_secs(8);
/// Au retour du réseau, nouvelle recherche si la dernière date de plus d'une heure (ou a échoué).
const RECHECK_ON_NETWORK_MS: u64 = 3600 * 1000;
/// Nombre d'essais d'installation d'une mise à jour en cache avant de l'abandonner.
const MAX_CACHED_ATTEMPTS: u32 = 2;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum Phase {
    /// Rien à signaler (à jour, ou pas encore vérifié).
    #[default]
    Idle,
    Checking,
    Available,
    Downloading,
    /// Téléchargée et vérifiée : prête à être installée.
    Ready,
    Installing,
}

/// État transmis à la coquille (dans l'instantané et par l'événement `trame://update`).
#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    /// Installation possible (désactivée dans une compilation de développement).
    pub can_install: bool,
    pub phase: Phase,
    pub current_version: String,
    pub version: Option<String>,
    pub notes: Option<String>,
    pub date: Option<String>,
    pub downloaded: u64,
    pub total: Option<u64>,
    /// Dernière erreur (recherche, téléchargement ou installation), effacée au succès suivant.
    pub error: Option<String>,
    pub error_code: Option<String>,
    pub last_check_ms: Option<u64>,
    pub auto_install: bool,
}

/// Mise à jour téléchargée en mode automatique, installée au prochain démarrage si trame est
/// fermé brutalement (arrêt de l'ordinateur) avant d'avoir pu l'installer à la fermeture.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CachedUpdate {
    pub version: String,
    /// Manifeste tel que reçu : `Updater::restore_update` le relit sans réseau. La signature
    /// de l'archive est revérifiée avant l'installation (et doit porter la même version).
    pub raw_json: Value,
    #[serde(default)]
    pub attempts: u32,
}

struct Ready {
    update: Update,
    bytes: Vec<u8>,
}

#[derive(Default)]
pub struct UpdateState {
    info: Mutex<UpdateInfo>,
    found: Mutex<Option<Update>>,
    ready: Mutex<Option<Ready>>,
    /// Une recherche ou un téléchargement est en cours.
    busy: tokio::sync::Mutex<()>,
    /// Version déjà annoncée par une notification native (une seule fois par version).
    notified: Mutex<Option<String>>,
    /// L'installation à la fermeture a déjà été tentée.
    exit_done: AtomicBool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Origin {
    /// Démarrage, toutes les 6 heures, retour du réseau : aucun message en cas d'échec.
    Auto,
    /// Bouton des paramètres : le résultat s'affiche dans la coquille.
    Manual,
    /// Menu de l'icône : la fenêtre est peut-être masquée, le résultat part en notification.
    Tray,
}

/// Les mises à jour ne s'installent que depuis une version compilée (`pnpm tauri build`) :
/// en développement, l'exécutable n'est pas installé et la recherche sert seulement à tester
/// le bandeau. `TRAME_UPDATER_DEV=1` lève ce verrou (à vos risques).
fn can_install() -> bool {
    !cfg!(debug_assertions) || std::env::var("TRAME_UPDATER_DEV").map(|v| v == "1").unwrap_or(false)
}

pub fn info<R: Runtime>(app: &AppHandle<R>) -> UpdateInfo {
    let mut i = app.state::<UpdateState>().info.lock().unwrap().clone();
    let state = app.state::<AppState>();
    let c = state.config.lock().unwrap();
    i.can_install = can_install();
    i.current_version = app.package_info().version.to_string();
    i.last_check_ms = c.update_last_check_ms;
    i.auto_install = c.auto_update;
    i
}

fn emit<R: Runtime>(app: &AppHandle<R>) {
    let _ = app.emit("trame://update", info(app));
}

fn set_info<R: Runtime>(app: &AppHandle<R>, f: impl FnOnce(&mut UpdateInfo)) {
    f(&mut app.state::<UpdateState>().info.lock().unwrap());
    emit(app);
}

fn pending_marks<R: Runtime>(app: &AppHandle<R>) -> usize {
    app.state::<AppState>().offline.lock().unwrap().pending()
}

fn plural(n: usize) -> &'static str {
    if n > 1 { "s" } else { "" }
}

/// Traduit une erreur du plugin en message clair pour l'utilisateur.
fn map_error(e: &UpdaterError) -> ApiError {
    match e {
        UpdaterError::Reqwest(r) if r.is_connect() || r.is_timeout() || r.is_request() => ApiError::new(
            0,
            "maj_hors_ligne",
            "Impossible de joindre le serveur des mises à jour. Vérifiez la connexion internet, puis réessayez.",
        ),
        UpdaterError::ReleaseNotFound => ApiError::new(404, "maj_aucune_version", "Aucune version de trame n'est encore publiée en ligne."),
        UpdaterError::TargetNotFound(_) | UpdaterError::TargetsNotFound(_) => ApiError::new(
            404,
            "maj_systeme",
            "La dernière version publiée ne contient pas encore d'installateur pour ce système.",
        ),
        UpdaterError::Minisign(_)
        | UpdaterError::Base64(_)
        | UpdaterError::SignatureUtf8(_)
        | UpdaterError::SignedVersionMismatch { .. }
        | UpdaterError::MissingSignedVersion => ApiError::new(
            422,
            "maj_signature",
            "La signature de la mise à jour est invalide : elle a été refusée par sécurité et rien n'a été installé.",
        ),
        UpdaterError::Network(m) => ApiError::new(0, "maj_telechargement", format!("Téléchargement interrompu ({m}). Réessayez plus tard.")),
        UpdaterError::Reqwest(_) => ApiError::new(0, "maj_telechargement", "Téléchargement interrompu. Réessayez plus tard."),
        UpdaterError::Serialization(_) | UpdaterError::Semver(_) => {
            ApiError::new(502, "maj_manifeste", "Le fichier de version publié est illisible. Réessayez plus tard.")
        }
        other => ApiError::new(500, "maj_erreur", format!("Mise à jour impossible : {other}")),
    }
}

fn record_error<R: Runtime>(app: &AppHandle<R>, err: &ApiError, phase: Phase) {
    set_info(app, |i| {
        i.phase = phase;
        i.error = Some(err.message.clone());
        i.error_code = Some(err.code.clone());
    });
}

fn build_updater<R: Runtime>(app: &AppHandle<R>) -> Result<tauri_plugin_updater::Updater, UpdaterError> {
    let handle = app.clone();
    app.updater_builder()
        .timeout(Duration::from_secs(60))
        // Windows : l'installateur prend le relais et l'application se ferme ; sans cela,
        // l'icône resterait affichée dans la zone de notification jusqu'au survol.
        .on_before_exit(move || {
            let _ = handle.remove_tray_by_id(crate::tray::TRAY_ID);
        })
        .build()
}

/* ------------------------------------------------------------------ */
/* Recherche                                                           */
/* ------------------------------------------------------------------ */

pub fn start<R: Runtime>(app: &AppHandle<R>) {
    let a = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(FIRST_CHECK_DELAY).await;
        let mut last = Instant::now();
        let _ = check(&a, Origin::Auto).await;
        loop {
            // Réveil régulier plutôt qu'une longue attente : après une mise en veille de
            // l'ordinateur, la recherche se fait dès le réveil si elle est due.
            tokio::time::sleep(Duration::from_secs(10 * 60)).await;
            if last.elapsed() >= CHECK_EVERY {
                last = Instant::now();
                let _ = check(&a, Origin::Auto).await;
            }
        }
    });
}

/// Retour du réseau : nouvelle recherche si la précédente a échoué ou date de plus d'une heure.
pub fn on_network_back<R: Runtime>(app: &AppHandle<R>) {
    let i = info(app);
    let stale = i.last_check_ms.map(|t| now_ms().saturating_sub(t) > RECHECK_ON_NETWORK_MS).unwrap_or(true);
    if i.error.is_some() || stale {
        let a = app.clone();
        tauri::async_runtime::spawn(async move {
            let _ = check(&a, Origin::Auto).await;
        });
    }
}

/// Menu de l'icône : recherche et résultat en notification (la fenêtre peut être masquée).
pub fn check_from_tray<R: Runtime>(app: &AppHandle<R>) {
    let a = app.clone();
    tauri::async_runtime::spawn(async move {
        let _ = check(&a, Origin::Tray).await;
    });
}

pub async fn check<R: Runtime>(app: &AppHandle<R>, origin: Origin) -> Result<UpdateInfo, ApiError> {
    let st = app.state::<UpdateState>();
    let Ok(guard) = st.busy.try_lock() else {
        // Recherche ou téléchargement déjà en cours : l'état courant suffit.
        return Ok(info(app));
    };
    let prev = st.info.lock().unwrap().phase;
    if matches!(prev, Phase::Ready | Phase::Installing) {
        drop(guard);
        if origin == Origin::Tray {
            crate::shell::dispatch_action(app, "updates");
        }
        return Ok(info(app));
    }
    // Une mise à jour déjà annoncée reste affichée pendant la nouvelle recherche (pas de clignotement).
    if prev == Phase::Idle {
        set_info(app, |i| i.phase = Phase::Checking);
    }

    let result = match build_updater(app) {
        Ok(u) => u.check().await,
        Err(e) => Err(e),
    };
    {
        let state = app.state::<AppState>();
        state.config.lock().unwrap().update_last_check_ms = Some(now_ms());
    }
    state::save_config(app);

    let update = match result {
        Ok(u) => u,
        Err(e) => {
            log::warn!("recherche de mise à jour : {e}");
            let err = map_error(&e);
            let back = if prev == Phase::Checking { Phase::Idle } else { prev };
            record_error(app, &err, back);
            if origin == Origin::Tray {
                notify(app, "trame — mises à jour", &err.message);
            }
            return Err(err);
        }
    };

    let Some(update) = update else {
        *st.found.lock().unwrap() = None;
        set_info(app, |i| {
            *i = UpdateInfo::default();
        });
        if origin == Origin::Tray {
            let v = app.package_info().version.to_string();
            notify(app, "trame est à jour", &format!("Vous utilisez la dernière version ({v})."));
        }
        return Ok(info(app));
    };

    let version = update.version.clone();
    let notes = update.body.clone().map(|b| b.trim().to_string()).filter(|b| !b.is_empty());
    let date = update.raw_json.get("pub_date").and_then(|d| d.as_str()).map(String::from);
    *st.found.lock().unwrap() = Some(update);
    set_info(app, |i| {
        i.phase = Phase::Available;
        i.version = Some(version.clone());
        i.notes = notes;
        i.date = date;
        i.downloaded = 0;
        i.total = None;
        i.error = None;
        i.error_code = None;
    });
    drop(guard);

    let auto = app.state::<AppState>().config.lock().unwrap().auto_update;
    if auto && can_install() {
        // Mode automatique : téléchargement discret, installation à la fermeture.
        let a = app.clone();
        tauri::async_runtime::spawn(async move {
            if download(&a).await.is_ok() {
                persist_cache(&a);
                announce(
                    &a,
                    &format!("trame {} est prête", info(&a).version.unwrap_or_default()),
                    "La mise à jour s'installera à la fermeture de trame ou au prochain démarrage.",
                );
            }
        });
    } else {
        announce(app, "Mise à jour de trame disponible", &format!("La version {version} est prête à être installée. Ouvrez trame pour l'installer."));
    }
    if origin == Origin::Tray {
        // Affiche la fenêtre et réaffiche le bandeau (même après « Plus tard »).
        crate::shell::dispatch_action(app, "updates");
    }
    Ok(info(app))
}

/// Notification native, une seule fois par version.
fn announce<R: Runtime>(app: &AppHandle<R>, title: &str, body: &str) {
    let version = info(app).version;
    let st = app.state::<UpdateState>();
    let fresh = {
        let mut n = st.notified.lock().unwrap();
        let fresh = version.is_some() && *n != version;
        if fresh {
            *n = version;
        }
        fresh
    };
    if fresh {
        notify(app, title, body);
    }
}

/* ------------------------------------------------------------------ */
/* Téléchargement                                                      */
/* ------------------------------------------------------------------ */

/// Télécharge (et vérifie) la mise à jour trouvée ; attend un téléchargement déjà en cours.
pub async fn download<R: Runtime>(app: &AppHandle<R>) -> Result<(), ApiError> {
    let st = app.state::<UpdateState>();
    let _guard = st.busy.lock().await;
    if st.ready.lock().unwrap().is_some() {
        return Ok(());
    }
    let Some(update) = st.found.lock().unwrap().clone() else {
        return Err(ApiError::new(404, "maj_absente", "Aucune mise à jour à installer : lancez d'abord une recherche."));
    };
    set_info(app, |i| {
        i.phase = Phase::Downloading;
        i.downloaded = 0;
        i.total = None;
        i.error = None;
        i.error_code = None;
    });

    let progress_app = app.clone();
    let mut downloaded: u64 = 0;
    let mut last_emit = Instant::now();
    let mut last_pct: u64 = 0;
    let result = update
        .download(
            |chunk, total| {
                downloaded += chunk as u64;
                let pct = total.filter(|t| *t > 0).map(|t| downloaded * 100 / t).unwrap_or(0);
                // Au plus une dizaine d'événements par seconde.
                if pct != last_pct || last_emit.elapsed() >= Duration::from_millis(250) {
                    last_pct = pct;
                    last_emit = Instant::now();
                    set_info(&progress_app, |i| {
                        i.downloaded = downloaded;
                        i.total = total;
                    });
                }
            },
            || {},
        )
        .await;

    match result {
        Ok(bytes) => {
            *st.ready.lock().unwrap() = Some(Ready { update, bytes });
            set_info(app, |i| {
                i.phase = Phase::Ready;
                if let Some(t) = i.total {
                    i.downloaded = t;
                }
            });
            Ok(())
        }
        Err(e) => {
            log::warn!("téléchargement de la mise à jour : {e}");
            let err = map_error(&e);
            record_error(app, &err, Phase::Available);
            Err(err)
        }
    }
}

fn cache_file<R: Runtime>(app: &AppHandle<R>, version: &str) -> Option<PathBuf> {
    let safe: String = version.chars().filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '+')).collect();
    app.path().app_cache_dir().ok().map(|d| d.join("mises-a-jour").join(format!("trame-{safe}.maj")))
}

/// Mode automatique : garde l'archive vérifiée sur le disque pour l'installer au prochain
/// démarrage si trame n'a pas pu le faire à la fermeture (arrêt brutal de l'ordinateur).
fn persist_cache<R: Runtime>(app: &AppHandle<R>) {
    let st = app.state::<UpdateState>();
    let ready = st.ready.lock().unwrap();
    let Some(r) = ready.as_ref() else { return };
    let Some(path) = cache_file(app, &r.update.version) else { return };
    if let Some(dir) = path.parent() {
        let _ = std::fs::remove_dir_all(dir);
        let _ = std::fs::create_dir_all(dir);
    }
    if let Err(e) = std::fs::write(&path, &r.bytes) {
        log::warn!("mise en cache de la mise à jour impossible : {e}");
        return;
    }
    let cached = CachedUpdate { version: r.update.version.clone(), raw_json: r.update.raw_json.clone(), attempts: 0 };
    drop(ready);
    app.state::<AppState>().config.lock().unwrap().update_cache = Some(cached);
    state::save_config(app);
}

fn clear_cache<R: Runtime>(app: &AppHandle<R>) {
    let had = app.state::<AppState>().config.lock().unwrap().update_cache.take();
    if let Some(c) = had {
        if let Some(dir) = cache_file(app, &c.version).and_then(|p| p.parent().map(PathBuf::from)) {
            let _ = std::fs::remove_dir_all(dir);
        }
        state::save_config(app);
    }
}

/* ------------------------------------------------------------------ */
/* Installation                                                        */
/* ------------------------------------------------------------------ */

/// « Installer et redémarrer » : télécharge si besoin, installe puis relance trame.
/// Refuse (code `emargements_en_attente`) si des émargements hors ligne ne sont pas encore
/// synchronisés, sauf confirmation explicite (`force`).
pub async fn install_now<R: Runtime>(app: &AppHandle<R>, force: bool) -> Result<(), ApiError> {
    if !can_install() {
        return Err(ApiError::new(
            409,
            "maj_developpement",
            "Installation désactivée en développement : compilez l'application (pnpm tauri build) pour la tester.",
        ));
    }
    let pending = pending_marks(app);
    if pending > 0 && !force {
        return Err(ApiError::new(
            409,
            "emargements_en_attente",
            format!(
                "{pending} émargement{s} hors ligne {n} pas encore synchronisé{s}. Synchronisez avant d'installer la mise à jour.",
                s = plural(pending),
                n = if pending > 1 { "ne sont" } else { "n'est" },
            ),
        ));
    }
    download(app).await?;

    let st = app.state::<UpdateState>();
    let Some(ready) = st.ready.lock().unwrap().take() else {
        return Err(ApiError::new(404, "maj_absente", "Aucune mise à jour à installer."));
    };
    set_info(app, |i| i.phase = Phase::Installing);
    // Laisse la coquille afficher « Redémarrage… » et enregistre tout avant de quitter.
    tokio::time::sleep(Duration::from_millis(700)).await;
    clear_cache(app);
    state::save_config(app);
    state::save_offline(app);
    st.exit_done.store(true, Ordering::SeqCst);

    let Ready { update, bytes } = ready;
    let keep = update.clone();
    // Windows : lance l'installateur (mode passif, sans droits administrateur pour une
    // installation par utilisateur) puis quitte ; l'installateur relance trame.
    let res = tauri::async_runtime::spawn_blocking(move || update.install(&bytes)).await;
    match res {
        Ok(Ok(())) => {
            // macOS : le paquet .app a été remplacé, on relance la nouvelle version.
            app.restart();
        }
        Ok(Err(e)) => {
            log::error!("installation de la mise à jour : {e}");
            st.exit_done.store(false, Ordering::SeqCst);
            *st.found.lock().unwrap() = Some(keep);
            let err = map_error(&e);
            let err = if err.code == "maj_erreur" {
                ApiError::new(500, "maj_installation", format!("Installation impossible : {e}. trame continue avec la version actuelle."))
            } else {
                err
            };
            record_error(app, &err, Phase::Available);
            Err(err)
        }
        Err(e) => {
            st.exit_done.store(false, Ordering::SeqCst);
            *st.found.lock().unwrap() = Some(keep);
            let err = ApiError::new(500, "maj_installation", format!("Installation impossible : {e}."));
            record_error(app, &err, Phase::Available);
            Err(err)
        }
    }
}

/// Fermeture de trame (« Quitter ») en mode automatique : installe la mise à jour prête, sans
/// relancer l'application. Ne fait rien si des émargements attendent d'être synchronisés.
pub fn install_on_exit<R: Runtime>(app: &AppHandle<R>) {
    let st = app.state::<UpdateState>();
    if st.exit_done.swap(true, Ordering::SeqCst) || !can_install() {
        return;
    }
    if !app.state::<AppState>().config.lock().unwrap().auto_update || pending_marks(app) > 0 {
        return;
    }
    let Some(Ready { update, bytes }) = st.ready.lock().unwrap().take() else { return };
    clear_cache(app);
    log::info!("installation de trame {} à la fermeture", update.version);
    if let Err(e) = update.restart_after_install(false).install(&bytes) {
        log::error!("installation à la fermeture impossible : {e}");
    }
}

/// Démarrage : si une mise à jour téléchargée en mode automatique n'a pas pu être installée
/// (arrêt brutal), l'installe avant d'ouvrir la fenêtre, puis relance trame.
/// Renvoie sans rien faire si rien n'est en attente, si des émargements ne sont pas encore
/// synchronisés, ou si l'archive en cache n'est plus valable.
pub fn install_cached_at_launch<R: Runtime>(app: &AppHandle<R>) {
    if !can_install() {
        return;
    }
    let state = app.state::<AppState>();
    let (auto, cache) = {
        let c = state.config.lock().unwrap();
        (c.auto_update, c.update_cache.clone())
    };
    let Some(cache) = cache else { return };
    if !auto || cache.attempts >= MAX_CACHED_ATTEMPTS {
        clear_cache(app);
        return;
    }
    if pending_marks(app) > 0 {
        return; // on attendra que les émargements soient envoyés
    }
    let bytes = match cache_file(app, &cache.version).map(std::fs::read) {
        Some(Ok(b)) => b,
        _ => {
            clear_cache(app);
            return;
        }
    };
    let update = match build_updater(app).and_then(|u| u.restore_update(cache.raw_json.clone())) {
        Ok(Some(u)) => u,
        Ok(None) => {
            // Déjà installée (ou plus récente) : le cache ne sert plus.
            clear_cache(app);
            return;
        }
        Err(e) => {
            log::warn!("mise à jour en cache illisible : {e}");
            clear_cache(app);
            return;
        }
    };
    if let Err(e) = update.verify(&bytes) {
        log::warn!("mise à jour en cache refusée : {e}");
        clear_cache(app);
        return;
    }
    if let Some(c) = state.config.lock().unwrap().update_cache.as_mut() {
        c.attempts += 1;
    }
    state::save_config(app);
    log::info!("installation au démarrage de trame {}", update.version);
    match update.install(&bytes) {
        Ok(()) => {
            clear_cache(app);
            app.restart();
        }
        Err(e) => log::error!("installation au démarrage impossible : {e}"),
    }
}

/// Active ou désactive l'installation automatique.
pub fn set_auto<R: Runtime>(app: &AppHandle<R>, enabled: bool) {
    app.state::<AppState>().config.lock().unwrap().auto_update = enabled;
    state::save_config(app);
    if enabled {
        // Une mise à jour déjà trouvée : la préparer tout de suite pour la fermeture.
        let phase = app.state::<UpdateState>().info.lock().unwrap().phase;
        if matches!(phase, Phase::Available | Phase::Ready) && can_install() {
            let a = app.clone();
            tauri::async_runtime::spawn(async move {
                if download(&a).await.is_ok() {
                    persist_cache(&a);
                }
            });
        }
    } else {
        clear_cache(app);
    }
    emit(app);
}

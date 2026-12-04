//! État de l'application et persistance locale (plugin officiel `store`).
//!
//! Fichier `trame.json` dans le dossier de données de l'application :
//! - `config`  : serveur, jeton de poste, espace, licence, dernier contrôle ;
//! - `offline` : pack hors ligne (cours + apprenants) et émargements saisis localement.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, Runtime};
use tauri_plugin_store::StoreExt;

use crate::device::DeviceInfo;

pub const STORE_FILE: &str = "trame.json";
pub const TITLEBAR_HEIGHT: f64 = 44.0;

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or(Duration::ZERO)
        .as_millis() as u64
}

/// Adresse proposée au premier lancement : le service en ligne de trame (domaine Vercel tant que
/// app.trame.re n'est pas branché). Une compilation peut en fixer une autre :
/// `TRAME_DEFAULT_SERVER_URL=http://localhost:3000 pnpm tauri build`.
pub fn default_server_url() -> &'static str {
    match option_env!("TRAME_DEFAULT_SERVER_URL") {
        Some(url) if !url.trim().is_empty() => url,
        _ if cfg!(debug_assertions) => "http://localhost:3000",
        _ => "https://trame-web.vercel.app",
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct OrgInfo {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub slug: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LicenceInfo {
    #[serde(default)]
    pub plan: String,
    #[serde(default)]
    pub plan_label: String,
    #[serde(default)]
    pub expires_at: Option<String>,
    #[serde(default)]
    pub max_activations: Option<u32>,
    #[serde(default)]
    pub active_devices: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Config {
    pub server_url: Option<String>,
    /// Jeton de poste signé par le serveur. Ne quitte jamais le processus Rust
    /// (jamais transmis à la coquille web).
    pub device_token: Option<String>,
    /// Clé masquée (ex. `TRM-HDKN-••••-UJWY`) pour l'affichage.
    pub key_hint: Option<String>,
    pub device_name: Option<String>,
    pub org: Option<OrgInfo>,
    pub licence: Option<LicenceInfo>,
    pub activated_at_ms: Option<u64>,
    /// actif | revoque | suspendu | expire | verification_requise | inactif
    pub licence_status: String,
    pub licence_message: Option<String>,
    pub last_check_ms: Option<u64>,
    pub last_check_ok_ms: Option<u64>,
    pub tray_hint_shown: bool,
    /// Identifiant de secours si l'identifiant matériel est illisible.
    pub fallback_device_id: Option<String>,
    /// Installer automatiquement les mises à jour (à la fermeture ou au prochain démarrage).
    pub auto_update: bool,
    /// Dernière recherche de mise à jour (réussie ou non).
    pub update_last_check_ms: Option<u64>,
    /// Mise à jour téléchargée en mode automatique, en attente d'installation (voir updates.rs).
    pub update_cache: Option<crate::updates::CachedUpdate>,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            server_url: None,
            device_token: None,
            key_hint: None,
            device_name: None,
            org: None,
            licence: None,
            activated_at_ms: None,
            licence_status: "inactif".into(),
            licence_message: None,
            last_check_ms: None,
            last_check_ok_ms: None,
            tray_hint_shown: false,
            fallback_device_id: None,
            auto_update: false,
            update_last_check_ms: None,
            update_cache: None,
        }
    }
}

impl Config {
    pub fn activated(&self) -> bool {
        self.server_url.is_some() && self.device_token.is_some()
    }
    pub fn blocked(&self) -> bool {
        self.activated() && self.licence_status != "actif"
    }
}

/// Un émargement saisi sur le poste.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Mark {
    pub client_id: String,
    pub course_id: String,
    pub learner_id: String,
    /// present | absent | retard | excuse
    pub status: String,
    /// ISO 8601, horloge du poste
    pub signed_at: String,
    #[serde(default)]
    pub justification: Option<String>,
    /// pending | synced | rejected
    pub state: String,
    #[serde(default)]
    pub message: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct OfflineData {
    /// Réponse brute de `GET /api/desktop/offline-pack` (contient `packToken`).
    pub pack: Option<Value>,
    pub pack_fetched_ms: Option<u64>,
    /// Clé : `courseId|learnerId`
    pub marks: HashMap<String, Mark>,
    pub last_sync_ms: Option<u64>,
    pub last_sync_message: Option<String>,
}

impl OfflineData {
    pub fn pending(&self) -> usize {
        self.marks.values().filter(|m| m.state == "pending").count()
    }
    pub fn rejected(&self) -> usize {
        self.marks.values().filter(|m| m.state == "rejected").count()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Layout {
    /// La coquille occupe toute la fenêtre (activation, hors ligne, paramètres, blocage).
    Full,
    /// Barre de titre de 44 px + back-office distant en dessous.
    Bar,
}

pub struct AppState {
    pub config: Mutex<Config>,
    pub offline: Mutex<OfflineData>,
    pub layout: Mutex<Layout>,
    pub online: AtomicBool,
    pub online_known: AtomicBool,
    /// Le réseau a été coupé depuis le dernier chargement du back-office : recharger en y revenant.
    pub web_stale: AtomicBool,
    pub web_session: Mutex<Option<Value>>,
    pub seen_notifications: Mutex<Option<HashSet<String>>>,
    pub last_pack_attempt_ms: AtomicU64,
    /// Hauteur (px logiques) du bandeau affiché sous la barre de titre en mode « barre »
    /// (mise à jour disponible) : la coquille s'agrandit d'autant, le back-office descend.
    pub banner_px: AtomicU32,
    pub sync_lock: tokio::sync::Mutex<()>,
    pub http: reqwest::Client,
    pub device: DeviceInfo,
}

impl AppState {
    pub fn is_online(&self) -> bool {
        self.online.load(Ordering::SeqCst)
    }
}

pub fn load_state<R: Runtime>(app: &AppHandle<R>) -> Result<AppState, String> {
    let store = app.store(STORE_FILE).map_err(|e| e.to_string())?;
    let mut config: Config = store
        .get("config")
        .and_then(|v| serde_json::from_value(v).ok())
        .unwrap_or_default();
    let offline: OfflineData = store
        .get("offline")
        .and_then(|v| serde_json::from_value(v).ok())
        .unwrap_or_default();

    // Version de tauri.conf.json (et non de Cargo.toml) : la CI y injecte le numéro de la release.
    let app_version = app.package_info().version.to_string();
    let device = crate::device::collect(&mut config, &app_version);
    store.set("config", serde_json::to_value(&config).unwrap_or(Value::Null));
    let _ = store.save();

    let http = reqwest::Client::builder()
        .user_agent(format!("trame-desktop/{app_version}"))
        .connect_timeout(Duration::from_secs(6))
        .timeout(Duration::from_secs(25))
        .build()
        .map_err(|e| e.to_string())?;

    Ok(AppState {
        config: Mutex::new(config),
        offline: Mutex::new(offline),
        layout: Mutex::new(Layout::Full),
        online: AtomicBool::new(false),
        online_known: AtomicBool::new(false),
        web_stale: AtomicBool::new(false),
        web_session: Mutex::new(None),
        seen_notifications: Mutex::new(None),
        last_pack_attempt_ms: AtomicU64::new(0),
        banner_px: AtomicU32::new(0),
        sync_lock: tokio::sync::Mutex::new(()),
        http,
        device,
    })
}

pub fn save_config<R: Runtime>(app: &AppHandle<R>) {
    let state = app.state::<AppState>();
    let value = serde_json::to_value(&*state.config.lock().unwrap()).unwrap_or(Value::Null);
    if let Ok(store) = app.store(STORE_FILE) {
        store.set("config", value);
        if let Err(e) = store.save() {
            log::error!("enregistrement de la configuration impossible : {e}");
        }
    }
}

pub fn save_offline<R: Runtime>(app: &AppHandle<R>) {
    let state = app.state::<AppState>();
    let value = serde_json::to_value(&*state.offline.lock().unwrap()).unwrap_or(Value::Null);
    if let Ok(store) = app.store(STORE_FILE) {
        store.set("offline", value);
        if let Err(e) = store.save() {
            log::error!("enregistrement des données hors ligne impossible : {e}");
        }
    }
}

/* ------------------------------------------------------------------ */
/* Instantané transmis à la coquille                                   */
/* ------------------------------------------------------------------ */

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PackSummary {
    pub generated_at: Option<String>,
    pub expires_at: Option<String>,
    pub fetched_ms: Option<u64>,
    pub courses: usize,
    pub learners: usize,
    pub user_name: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub app_version: String,
    pub default_server_url: String,
    pub server_url: Option<String>,
    pub activated: bool,
    pub key_hint: Option<String>,
    pub device: DeviceInfo,
    pub device_name: Option<String>,
    pub org: Option<OrgInfo>,
    pub licence: Option<LicenceInfo>,
    pub licence_status: String,
    pub licence_message: Option<String>,
    pub activated_at_ms: Option<u64>,
    pub last_check_ms: Option<u64>,
    pub last_check_ok_ms: Option<u64>,
    pub online: bool,
    pub online_known: bool,
    pub pending: usize,
    pub rejected: usize,
    pub last_sync_ms: Option<u64>,
    pub last_sync_message: Option<String>,
    pub pack: Option<PackSummary>,
    pub web_session: Option<Value>,
    pub layout: Layout,
    pub update: crate::updates::UpdateInfo,
}

pub fn pack_summary(o: &OfflineData) -> Option<PackSummary> {
    let p = o.pack.as_ref()?;
    let len = |k: &str| p.get(k).and_then(|v| v.as_array()).map(|a| a.len()).unwrap_or(0);
    let s = |k: &str| p.get(k).and_then(|v| v.as_str()).map(String::from);
    Some(PackSummary {
        generated_at: s("generatedAt"),
        expires_at: s("expiresAt"),
        fetched_ms: o.pack_fetched_ms,
        courses: len("courses"),
        learners: len("learners"),
        user_name: p
            .get("user")
            .and_then(|u| u.get("name"))
            .and_then(|v| v.as_str())
            .map(String::from),
    })
}

pub fn snapshot<R: Runtime>(app: &AppHandle<R>) -> Snapshot {
    let state = app.state::<AppState>();
    let c = state.config.lock().unwrap().clone();
    let o = state.offline.lock().unwrap().clone();
    let web_session = state.web_session.lock().unwrap().clone();
    let layout = *state.layout.lock().unwrap();
    Snapshot {
        app_version: app.package_info().version.to_string(),
        default_server_url: default_server_url().into(),
        server_url: c.server_url.clone(),
        activated: c.activated(),
        key_hint: c.key_hint.clone(),
        device: state.device.clone(),
        device_name: c.device_name.clone(),
        org: c.org.clone(),
        licence: c.licence.clone(),
        licence_status: c.licence_status.clone(),
        licence_message: c.licence_message.clone(),
        activated_at_ms: c.activated_at_ms,
        last_check_ms: c.last_check_ms,
        last_check_ok_ms: c.last_check_ok_ms,
        online: state.is_online(),
        online_known: state.online_known.load(Ordering::SeqCst),
        pending: o.pending(),
        rejected: o.rejected(),
        last_sync_ms: o.last_sync_ms,
        last_sync_message: o.last_sync_message.clone(),
        pack: pack_summary(&o),
        web_session,
        layout,
        update: crate::updates::info(app),
    }
}

/// Prévient la coquille que l'état a changé (elle relit l'instantané joint).
pub fn emit_state<R: Runtime>(app: &AppHandle<R>) {
    let snap = snapshot(app);
    crate::tray::refresh_tooltip(app, &snap);
    let _ = app.emit("trame://state", snap);
}

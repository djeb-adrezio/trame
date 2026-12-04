//! Fenêtre principale : deux webviews dans une seule fenêtre sans décorations natives
//! (sous macOS : barre native transparente, boutons ronds du système en surimpression).
//!
//! ```text
//! ┌──────────────────────────────────────────────┐
//! │ « shell » : coquille locale (Vite + React)   │ ← 44 px en mode Bar, toute la fenêtre en mode Full
//! ├──────────────────────────────────────────────┤
//! │ « web » : back-office distant (/app)         │ ← masquée en mode Full
//! └──────────────────────────────────────────────┘
//! ```
//!
//! La webview « web » charge le serveur trame tel quel (connexion web normale, cookies
//! Better Auth) et n'a AUCUN accès à l'IPC Tauri (aucune capability `remote`). Ses
//! raccourcis clavier remontent par `window.open("https://trame.action/…")`, intercepté
//! par `on_new_window` : pas de pont JavaScript → Rust exposé au contenu distant.

use std::sync::atomic::Ordering;

use serde_json::json;
use tauri::webview::{NewWindowResponse, PageLoadEvent, WebviewBuilder};
use tauri::window::{Color, WindowBuilder};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, Runtime, Url, Webview, WebviewUrl};
use tauri_plugin_opener::OpenerExt;

use crate::state::{AppState, Layout, TITLEBAR_HEIGHT};

pub const MAIN: &str = "main";
pub const SHELL: &str = "shell";
pub const WEB: &str = "web";

/// Hôte fictif utilisé comme canal des raccourcis du back-office vers l'application.
const ACTION_HOST: &str = "trame.action";

/// Domaines autorisés dans la webview en plus du serveur : connexion Google / Microsoft
/// et paiement Stripe (pages de redirection). Tout le reste s'ouvre dans le navigateur.
const ALLOWED_HOSTS: &[&str] = &[
    "accounts.google.com",
    "login.microsoftonline.com",
    "login.live.com",
    "checkout.stripe.com",
    "billing.stripe.com",
    "hooks.stripe.com",
];

pub fn create_main_window<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let config = app
        .config()
        .app
        .windows
        .iter()
        .find(|w| w.label == MAIN)
        .cloned()
        .expect("fenêtre « main » absente de tauri.conf.json");
    let window = WindowBuilder::from_config(app, &config)?.build()?;
    let size = window.inner_size()?;
    let shell = WebviewBuilder::new(SHELL, WebviewUrl::App("index.html".into()))
        .background_color(Color(255, 255, 255, 255))
        .zoom_hotkeys_enabled(false);
    window.add_child(shell, PhysicalPosition::new(0, 0), size)?;
    window.show()?;
    Ok(())
}

/// Hauteur de la coquille en mode « barre » : barre de titre, plus le bandeau éventuel
/// (mise à jour disponible) qui pousse le back-office vers le bas.
fn bar_height<R: Runtime>(window: &tauri::Window<R>) -> u32 {
    let scale = window.scale_factor().unwrap_or(1.0);
    let banner = window.app_handle().state::<AppState>().banner_px.load(Ordering::SeqCst) as f64;
    ((TITLEBAR_HEIGHT + banner) * scale).round() as u32
}

/// Place les deux webviews selon le mode courant (appelé aussi à chaque redimensionnement).
pub fn apply_layout<R: Runtime>(app: &AppHandle<R>) {
    let Some(window) = app.get_window(MAIN) else { return };
    let Ok(size) = window.inner_size() else { return };
    if size.width == 0 || size.height == 0 {
        return; // fenêtre réduite
    }
    let layout = *app.state::<AppState>().layout.lock().unwrap();
    let bar = bar_height(&window).min(size.height);
    let shell = app.get_webview(SHELL);
    let web = app.get_webview(WEB);
    match layout {
        Layout::Full => {
            if let Some(s) = &shell {
                let _ = s.set_position(PhysicalPosition::new(0, 0));
                let _ = s.set_size(size);
            }
            if let Some(w) = &web {
                let _ = w.hide();
            }
        }
        Layout::Bar => {
            if let Some(s) = &shell {
                let _ = s.set_position(PhysicalPosition::new(0, 0));
                let _ = s.set_size(PhysicalSize::new(size.width, bar));
            }
            if let Some(w) = &web {
                let _ = w.set_position(PhysicalPosition::new(0, bar as i32));
                let _ = w.set_size(PhysicalSize::new(size.width, size.height - bar));
                let _ = w.show();
            }
        }
    }
}

pub fn set_layout<R: Runtime>(app: &AppHandle<R>, layout: Layout) {
    *app.state::<AppState>().layout.lock().unwrap() = layout;
    apply_layout(app);
    if layout == Layout::Bar {
        if let Some(w) = app.get_webview(WEB) {
            let _ = w.set_focus();
        }
    } else if let Some(s) = app.get_webview(SHELL) {
        let _ = s.set_focus();
    }
}

pub fn show_main<R: Runtime>(app: &AppHandle<R>) {
    if let Some(w) = app.get_window(MAIN) {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// Envoie une action à la coquille (raccourci, menu de la zone de notification…).
pub fn dispatch_action<R: Runtime>(app: &AppHandle<R>, name: &str) {
    match name {
        "fullscreen" => {
            if let Some(w) = app.get_window(MAIN) {
                let fs = w.is_fullscreen().unwrap_or(false);
                let _ = w.set_fullscreen(!fs);
            }
        }
        _ => {
            show_main(app);
            let _ = app.emit("trame://action", json!({ "name": name }));
        }
    }
}

fn server_origin<R: Runtime>(app: &AppHandle<R>) -> Option<String> {
    app.state::<AppState>().config.lock().unwrap().server_url.clone()
}

fn same_origin(url: &Url, origin: &str) -> bool {
    url.origin().ascii_serialization() == origin
}

fn allowed_elsewhere(url: &Url) -> bool {
    url.host_str().map(|h| ALLOWED_HOSTS.contains(&h)).unwrap_or(false) && url.scheme() == "https"
}

/// Script injecté dans le back-office : marque la page comme « affichée dans l'app de bureau »
/// et relaie les raccourcis propres à l'application. Il ne s'exécute que sur l'origine du serveur.
fn init_script(origin: &str) -> String {
    let origin = serde_json::to_string(origin).unwrap_or_else(|_| "\"\"".into());
    // Touche de commande : ⌘ sur macOS, Ctrl ailleurs.
    let cmd = if cfg!(target_os = "macos") { "(e.metaKey && !e.ctrlKey)" } else { "(e.ctrlKey && !e.metaKey)" };
    // WebView2 gère seul F5, Ctrl+R et Alt+← ; WKWebView (macOS) n'a pas ces raccourcis de navigateur.
    let mac = if cfg!(target_os = "macos") { "true" } else { "false" };
    format!(
        r#"(function () {{
  if (window.top !== window || location.origin !== {origin}) return;
  var mark = function () {{ document.documentElement && document.documentElement.setAttribute("data-trame-desktop", "1"); }};
  mark(); document.addEventListener("DOMContentLoaded", mark);
  var send = function (name) {{ try {{ window.open("https://{ACTION_HOST}/" + name, "_blank"); }} catch (e) {{}} }};
  var mac = {mac};
  window.addEventListener("keydown", function (e) {{
    var k = (e.key || "").toLowerCase();
    var cmd = {cmd};
    var name = null;
    if (cmd && e.shiftKey && !e.altKey && k === "e") name = "offline";
    else if (cmd && e.shiftKey && !e.altKey && k === "s") name = "sync";
    else if (cmd && e.shiftKey && !e.altKey && k === "d") name = "home";
    else if (cmd && !e.shiftKey && !e.altKey && k === ",") name = "settings";
    else if (!mac && !e.ctrlKey && !e.shiftKey && !e.altKey && e.key === "F11") name = "fullscreen";
    else if (mac && cmd && !e.shiftKey && !e.altKey) {{
      if (k === "r") {{ e.preventDefault(); location.reload(); return; }}
      if (k === "[" || e.key === "ArrowLeft") {{ e.preventDefault(); history.back(); return; }}
      if (k === "]" || e.key === "ArrowRight") {{ e.preventDefault(); history.forward(); return; }}
    }}
    if (!name) return;
    e.preventDefault(); e.stopPropagation();
    send(name);
  }}, true);
}})();"#
    )
}

/// Crée (ou réutilise) la webview du back-office et l'amène sur `url`.
pub fn open_web<R: Runtime>(app: &AppHandle<R>, url: Url) -> tauri::Result<Webview<R>> {
    if let Some(w) = app.get_webview(WEB) {
        w.navigate(url)?;
        return Ok(w);
    }
    let window = app.get_window(MAIN).ok_or(tauri::Error::WindowNotFound)?;
    let origin = url.origin().ascii_serialization();

    let nav_app = app.clone();
    let nav_origin = origin.clone();
    let win_app = app.clone();
    let win_origin = origin.clone();
    let load_app = app.clone();
    let load_origin = origin.clone();

    let builder = WebviewBuilder::new(WEB, WebviewUrl::External(url))
        .initialization_script(init_script(&origin))
        .background_color(Color(255, 255, 255, 255))
        .zoom_hotkeys_enabled(true)
        .on_navigation(move |u| {
            if u.scheme() == "about" || same_origin(u, &nav_origin) || allowed_elsewhere(u) {
                return true;
            }
            if matches!(u.scheme(), "http" | "https" | "mailto" | "tel") {
                let _ = nav_app.opener().open_url(u.as_str(), None::<&str>);
            }
            false
        })
        .on_new_window(move |u, _features| {
            if u.host_str() == Some(ACTION_HOST) {
                let name = u.path().trim_start_matches('/').to_string();
                dispatch_action(&win_app, &name);
                return NewWindowResponse::Deny;
            }
            // Documents du back-office (PDF, attestations…) : nouvelle fenêtre qui partage la session.
            if same_origin(&u, &win_origin) || allowed_elsewhere(&u) {
                return NewWindowResponse::Allow;
            }
            if matches!(u.scheme(), "http" | "https" | "mailto" | "tel") {
                let _ = win_app.opener().open_url(u.as_str(), None::<&str>);
            }
            NewWindowResponse::Deny
        })
        .on_page_load(move |_webview, payload| {
            let url = payload.url().clone();
            let loading = matches!(payload.event(), PageLoadEvent::Started);
            let _ = load_app.emit("trame://web-load", json!({ "url": url.as_str(), "loading": loading }));
            if !loading && same_origin(&url, &load_origin) {
                let path = url.path();
                if path.starts_with("/app") || path.starts_with("/portail/formateur") {
                    crate::tasks::spawn_session_refresh(&load_app, true);
                }
            }
        });

    let size = window.inner_size()?;
    let bar = bar_height(&window).min(size.height);
    let web = window.add_child(
        builder,
        PhysicalPosition::new(0, bar as i32),
        PhysicalSize::new(size.width, size.height.saturating_sub(bar)),
    )?;
    app.state::<AppState>().last_pack_attempt_ms.store(0, Ordering::SeqCst);
    Ok(web)
}

/// URL absolue sur le serveur configuré.
pub fn server_url_for<R: Runtime>(app: &AppHandle<R>, path: &str) -> Option<Url> {
    let origin = server_origin(app)?;
    let path = if path.starts_with('/') { path.to_string() } else { format!("/{path}") };
    Url::parse(&format!("{origin}{path}")).ok()
}

/// Ferme la webview du back-office et efface sa session (désactivation du poste).
pub fn close_web<R: Runtime>(app: &AppHandle<R>) {
    if let Some(w) = app.get_webview(WEB) {
        let _ = w.clear_all_browsing_data();
        let _ = w.close();
    }
}

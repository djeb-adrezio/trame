//! trame — application de bureau (Tauri 2).
//!
//! Architecture : une fenêtre (Windows et macOS), deux webviews (voir `shell.rs`) :
//! - « shell » : coquille locale React (barre de titre, activation de licence,
//!   émargement hors ligne, paramètres du poste, écran de blocage) ;
//! - « web »   : le back-office trame distant (`/app`), sans aucun accès à l'IPC.

mod api;
mod commands;
mod device;
mod shell;
mod state;
mod tasks;
mod tray;
mod updates;

use tauri::{AppHandle, Manager, Runtime, WindowEvent};

use crate::state::AppState;

/// Masque la fenêtre dans la zone de notification (la synchronisation continue).
pub(crate) fn hide_main<R: Runtime>(app: &AppHandle<R>) {
    if let Some(w) = app.get_window(shell::MAIN) {
        let _ = w.hide();
    }
    let state = app.state::<AppState>();
    let first = {
        let mut c = state.config.lock().unwrap();
        let first = !c.tray_hint_shown;
        c.tray_hint_shown = true;
        first
    };
    if first {
        state::save_config(app);
        let body = if cfg!(target_os = "macos") {
            "L'application continue de synchroniser vos émargements depuis la barre des menus. Pour quitter : ⌘Q, ou l'icône trame de la barre des menus."
        } else {
            "L'application continue de synchroniser vos émargements depuis la zone de notification. Clic droit sur l'icône pour quitter."
        };
        tasks::notify(app, "trame reste disponible", body);
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Une seule instance : un second lancement ramène la fenêtre existante.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| shell::show_main(app)))
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        // Mises à jour signées (voir updates.rs) ; `process` sert à relancer l'application.
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            let handle = app.handle().clone();
            let st = state::load_state(&handle).map_err(|e| -> Box<dyn std::error::Error> { e.into() })?;
            app.manage(st);
            app.manage(updates::UpdateState::default());
            // Mise à jour automatique restée en attente (arrêt brutal) : installée avant
            // l'ouverture de la fenêtre, puis l'application redémarre.
            updates::install_cached_at_launch(&handle);
            shell::create_main_window(&handle)?;
            tray::create(&handle)?;
            tasks::start(&handle);
            updates::start(&handle);
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != shell::MAIN {
                return;
            }
            match event {
                WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. } => {
                    shell::apply_layout(window.app_handle());
                }
                WindowEvent::CloseRequested { api, .. } => {
                    api.prevent_close();
                    hide_main(window.app_handle());
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_state,
            commands::check_server,
            commands::check_connectivity,
            commands::activate,
            commands::login,
            commands::open_backoffice,
            commands::show_panel,
            commands::web_action,
            commands::check_licence,
            commands::refresh_pack,
            commands::get_offline_data,
            commands::mark_attendance,
            commands::sync_now,
            commands::clear_rejected,
            commands::reset_device,
            commands::open_external,
            commands::hide_to_tray,
            commands::quit_app,
            commands::check_update,
            commands::install_update,
            commands::set_auto_update,
            commands::set_banner,
        ])
        .build(tauri::generate_context!())
        .expect("erreur au lancement de trame")
        .run(|app, event| {
            match event {
                // Fermeture (« Quitter », ⌘Q) : en mode automatique, installe la mise à jour prête.
                tauri::RunEvent::Exit => updates::install_on_exit(app),
                // macOS : un clic sur l'icône du Dock rouvre la fenêtre masquée.
                #[cfg(target_os = "macos")]
                tauri::RunEvent::Reopen { .. } => shell::show_main(app),
                _ => {}
            }
        });
}

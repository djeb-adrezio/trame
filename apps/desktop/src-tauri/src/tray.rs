//! Icône et menu de la zone de notification (Windows) ou de la barre des menus (macOS).

use tauri::menu::{MenuBuilder, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Runtime};

use crate::shell;
use crate::state::Snapshot;

pub const TRAY_ID: &str = "trame-tray";

pub fn create<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let item = |id: &str, label: &str| MenuItem::with_id(app, id, label, true, None::<&str>);
    // Raccourci affiché à droite de l'entrée (menu Windows) ; macOS n'affiche pas ce texte libre.
    let hint = |label: &str, keys: &str| {
        if cfg!(target_os = "macos") {
            label.to_string()
        } else {
            format!("{label}\t{keys}")
        }
    };
    let menu = MenuBuilder::new(app)
        .item(&item("open", "Ouvrir trame")?)
        .item(&PredefinedMenuItem::separator(app)?)
        .item(&item("home", "Tableau de bord")?)
        .item(&item("planning", "Planning")?)
        .item(&item("emargement", "Émargement")?)
        .item(&item("catalogue", "Catalogue public")?)
        .item(&PredefinedMenuItem::separator(app)?)
        .item(&item("offline", &hint("Émargement hors ligne", "Ctrl+Maj+E"))?)
        .item(&item("sync", &hint("Synchroniser maintenant", "Ctrl+Maj+S"))?)
        .item(&item("licence", "Vérifier la licence")?)
        .item(&item("settings", &hint("Paramètres du poste", "Ctrl+,"))?)
        .item(&item("updates", "Rechercher des mises à jour…")?)
        .item(&PredefinedMenuItem::separator(app)?)
        .item(&item("quit", "Quitter trame")?)
        .build()?;

    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .tooltip("trame")
        .menu(&menu)
        // Windows : clic gauche = ouvrir, clic droit = menu. macOS : le menu s'ouvre au clic (usage de la barre des menus).
        .show_menu_on_left_click(cfg!(target_os = "macos"))
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => shell::show_main(app),
            "quit" => app.exit(0),
            "updates" => crate::updates::check_from_tray(app),
            other => shell::dispatch_action(app, other),
        })
        .on_tray_icon_event(|tray, event| {
            if cfg!(target_os = "macos") {
                return; // le clic ouvre le menu, qui contient « Ouvrir trame »
            }
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                shell::show_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

/// Infobulle : espace, état du réseau et émargements en attente.
pub fn refresh_tooltip<R: Runtime>(app: &AppHandle<R>, snap: &Snapshot) {
    let Some(tray) = app.tray_by_id(TRAY_ID) else { return };
    let mut text = match &snap.org {
        Some(o) => format!("trame — {}", o.name),
        None => "trame".to_string(),
    };
    if snap.online_known && !snap.online {
        text.push_str("\nHors ligne");
    }
    if snap.pending > 0 {
        text.push_str(&format!(
            "\n{} émargement{} en attente de synchronisation",
            snap.pending,
            if snap.pending > 1 { "s" } else { "" }
        ));
    }
    let _ = tray.set_tooltip(Some(text));
}

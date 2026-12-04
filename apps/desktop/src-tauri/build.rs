fn main() {
    // Les commandes de l'application ne sont PAS autorisées par défaut :
    // chacune doit être accordée explicitement dans `capabilities/shell.json`.
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(&[
            "get_state",
            "check_server",
            "check_connectivity",
            "activate",
            "login",
            "open_backoffice",
            "show_panel",
            "web_action",
            "check_licence",
            "refresh_pack",
            "get_offline_data",
            "mark_attendance",
            "sync_now",
            "clear_rejected",
            "reset_device",
            "open_external",
            "hide_to_tray",
            "quit_app",
            "check_update",
            "install_update",
            "set_auto_update",
            "set_banner",
        ])),
    )
    .expect("échec de tauri-build");
}

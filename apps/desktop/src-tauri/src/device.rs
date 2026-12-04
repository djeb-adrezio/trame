//! Identité du poste : identifiant stable, nom du poste, système d'exploitation.

use serde::Serialize;
use sha2::{Digest, Sha256};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::state::Config;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceInfo {
    /// Empreinte SHA-256 de l'identifiant matériel (MachineGuid sous Windows, IOPlatformUUID sous macOS) :
    /// stable d'une réinstallation à l'autre, sans exposer l'identifiant brut.
    pub id: String,
    /// Nom réseau de l'ordinateur (proposé comme nom du poste).
    pub hostname: String,
    pub os: String,
    pub app_version: String,
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn hash(parts: &[&str]) -> String {
    let mut h = Sha256::new();
    for p in parts {
        h.update(p.as_bytes());
        h.update(b"\x1f");
    }
    hex(&h.finalize())
}

fn os_label() -> String {
    let info = os_info::get();
    // Éditions Windows en français (« Core » est le nom interne de l'édition Famille).
    let name = info
        .edition()
        .map(|e| e.replace(" Core", " Famille").replace(" Professional", " Professionnel").replace(" Enterprise", " Entreprise"))
        .unwrap_or_else(|| match info.os_type() {
            os_info::Type::Macos => "macOS".to_string(),
            other => other.to_string(),
        });
    let version = info.version().to_string();
    if version.is_empty() || version == "Unknown" {
        name
    } else {
        format!("{name} ({version})")
    }
}

/// `app_version` : version de tauri.conf.json (la CI l'injecte à la compilation, voir bureau.yml).
pub fn collect(config: &mut Config, app_version: &str) -> DeviceInfo {
    let hostname = gethostname::gethostname().to_string_lossy().trim().to_string();
    let id = match machine_uid::get() {
        Ok(uid) if !uid.trim().is_empty() => format!("trm-{}", &hash(&["trame-desktop", uid.trim()])[..48]),
        _ => {
            // Repli : identifiant aléatoire conservé dans la configuration locale.
            config
                .fallback_device_id
                .get_or_insert_with(|| {
                    let nanos = SystemTime::now()
                        .duration_since(UNIX_EPOCH)
                        .map(|d| d.as_nanos())
                        .unwrap_or_default();
                    format!(
                        "trl-{}",
                        &hash(&["trame-desktop-fallback", &nanos.to_string(), &std::process::id().to_string(), &hostname])[..48]
                    )
                })
                .clone()
        }
    };
    DeviceInfo {
        id,
        hostname: if hostname.is_empty() { "Poste trame".into() } else { hostname },
        os: os_label(),
        app_version: app_version.to_string(),
    }
}

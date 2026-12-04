//! Appels au serveur trame (`/api/desktop/*`, `/api/v1/*`).
//!
//! Tout passe par Rust (reqwest) plutôt que par le `fetch` de la coquille :
//! pas de CORS, adresse du serveur libre (hébergement dédié), et le jeton de poste
//! ne transite jamais par JavaScript.

use reqwest::{Method, StatusCode};
use serde::Serialize;
use serde_json::{json, Value};
use tauri::Url;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiError {
    /// Code HTTP (0 = serveur injoignable).
    pub status: u16,
    pub code: String,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub extra: Option<Value>,
}

impl ApiError {
    pub fn new(status: u16, code: &str, message: impl Into<String>) -> Self {
        Self { status, code: code.into(), message: message.into(), extra: None }
    }
    pub fn network() -> Self {
        Self::new(0, "reseau", "Serveur injoignable. Vérifiez votre connexion internet et l'adresse du serveur.")
    }
}

impl std::fmt::Display for ApiError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{} ({})", self.message, self.code)
    }
}

impl From<tauri::Error> for ApiError {
    fn from(e: tauri::Error) -> Self {
        ApiError::new(0, "interne", format!("Erreur interne de l'application : {e}"))
    }
}

/// Normalise l'adresse saisie : origine seule, HTTPS obligatoire hors poste local.
pub fn normalize_server_url(input: &str) -> Result<String, ApiError> {
    let raw = input.trim().trim_end_matches('/');
    if raw.is_empty() {
        return Err(ApiError::new(400, "adresse_vide", "Indiquez l'adresse du serveur trame."));
    }
    let with_scheme = if raw.contains("://") {
        raw.to_string()
    } else if raw.starts_with("localhost") || raw.starts_with("127.0.0.1") {
        format!("http://{raw}")
    } else {
        format!("https://{raw}")
    };
    let url = Url::parse(&with_scheme)
        .map_err(|_| ApiError::new(400, "adresse_invalide", "Adresse invalide. Exemple : https://app.trame.re"))?;
    let host = url.host_str().unwrap_or_default().to_ascii_lowercase();
    let local = host == "localhost" || host == "127.0.0.1" || host == "[::1]" || host.ends_with(".localhost");
    match url.scheme() {
        "https" => {}
        "http" if local => {}
        "http" => {
            return Err(ApiError::new(400, "https_requis", "Pour protéger la licence et vos données, l'adresse doit commencer par https://"));
        }
        _ => return Err(ApiError::new(400, "adresse_invalide", "Adresse invalide : elle doit commencer par https://")),
    }
    if host.is_empty() {
        return Err(ApiError::new(400, "adresse_invalide", "Adresse invalide. Exemple : https://app.trame.re"));
    }
    Ok(url.origin().ascii_serialization())
}

pub fn join(server: &str, path: &str) -> String {
    format!("{}{}", server.trim_end_matches('/'), path)
}

pub struct Req<'a> {
    pub method: Method,
    pub url: String,
    pub token: Option<&'a str>,
    pub cookies: Option<String>,
    pub body: Option<Value>,
}

impl<'a> Req<'a> {
    pub fn get(url: String) -> Self {
        Self { method: Method::GET, url, token: None, cookies: None, body: None }
    }
    pub fn post(url: String, body: Value) -> Self {
        Self { method: Method::POST, url, token: None, cookies: None, body: Some(body) }
    }
    pub fn token(mut self, t: Option<&'a str>) -> Self {
        self.token = t;
        self
    }
    pub fn cookies(mut self, c: Option<String>) -> Self {
        self.cookies = c;
        self
    }
}

/// Exécute la requête et renvoie le JSON ; les erreurs `{ ok:false, code, message }` deviennent `ApiError`.
pub async fn send(client: &reqwest::Client, req: Req<'_>) -> Result<Value, ApiError> {
    let mut rb = client.request(req.method, &req.url).header("Accept", "application/json");
    if let Some(t) = req.token {
        rb = rb.bearer_auth(t);
    }
    if let Some(c) = req.cookies.filter(|c| !c.is_empty()) {
        rb = rb.header("Cookie", c);
    }
    if let Some(b) = req.body {
        rb = rb.json(&b);
    }
    let res = rb.send().await.map_err(|e| {
        log::warn!("requête {} échouée : {e}", req.url);
        ApiError::network()
    })?;
    let status = res.status();
    let text = res.text().await.map_err(|_| ApiError::network())?;
    let parsed: Option<Value> = serde_json::from_str(&text).ok();

    if status.is_success() {
        return parsed.ok_or_else(|| {
            ApiError::new(status.as_u16(), "reponse_inattendue", "Réponse inattendue du serveur : est-ce bien un serveur trame ?")
        });
    }
    let code = parsed
        .as_ref()
        .and_then(|v| v.get("code"))
        .and_then(|v| v.as_str())
        .unwrap_or(match status {
            StatusCode::UNAUTHORIZED => "non_connecte",
            StatusCode::FORBIDDEN => "interdit",
            StatusCode::NOT_FOUND => "introuvable",
            _ => "erreur_serveur",
        })
        .to_string();
    let message = parsed
        .as_ref()
        .and_then(|v| v.get("message").or_else(|| v.get("error")))
        .and_then(|v| v.as_str())
        .map(String::from)
        .unwrap_or_else(|| match status.as_u16() {
            401 => "Connexion requise.".into(),
            404 => "Service introuvable sur ce serveur : est-ce bien un serveur trame à jour ?".into(),
            502..=504 => "Le serveur trame est momentanément indisponible.".into(),
            s => format!("Le serveur a répondu par une erreur (HTTP {s})."),
        });
    Err(ApiError { status: status.as_u16(), code, message, extra: parsed })
}

/// Sonde rapide : le serveur répond-il, et est-ce un serveur trame ?
pub async fn ping(client: &reqwest::Client, server: &str) -> Result<(), ApiError> {
    let v = send(client, Req::get(join(server, "/api/desktop/ping"))).await?;
    if v.get("service").and_then(|s| s.as_str()) == Some("trame") {
        Ok(())
    } else {
        Err(ApiError::new(200, "pas_trame", "Ce serveur ne semble pas être un serveur trame."))
    }
}

pub fn heartbeat_body(app_version: &str, device_name: Option<&str>, os: &str) -> Value {
    let mut b = json!({ "appVersion": app_version, "os": os });
    if let Some(n) = device_name {
        b["deviceName"] = json!(n);
    }
    b
}

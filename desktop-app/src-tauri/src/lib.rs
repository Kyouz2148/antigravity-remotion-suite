use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::path::PathBuf;
use std::time::Duration;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub mcp_url: String,
    pub studio_url: String,
    pub auth_token: String,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            mcp_url: "http://localhost:3333/mcp".to_string(),
            studio_url: "http://localhost:3000".to_string(),
            auth_token: String::new(),
        }
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HealthResult {
    pub ok: bool,
    pub status_code: u16,
    pub server: Option<String>,
    pub version: Option<String>,
    pub uptime_sec: Option<u64>,
    pub studio_dir: Option<String>,
    pub error: Option<String>,
}

fn settings_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("Falha ao resolver diretório de configuração: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Falha ao criar pasta de config: {e}"))?;
    Ok(dir.join("settings.json"))
}

fn load_settings_internal(app: &AppHandle) -> AppSettings {
    let Ok(path) = settings_file_path(app) else {
        return AppSettings::default();
    };
    let Ok(raw) = fs::read_to_string(path) else {
        return AppSettings::default();
    };
    serde_json::from_str::<AppSettings>(&raw).unwrap_or_default()
}

fn build_http_client() -> Result<Client, String> {
    Client::builder()
        .timeout(Duration::from_secs(120))
        .build()
        .map_err(|e| format!("Falha ao iniciar cliente HTTP: {e}"))
}

fn derive_health_url(mcp_url: &str) -> String {
    let trimmed = mcp_url.trim().trim_end_matches('/');
    if let Some(prefix) = trimmed.strip_suffix("/mcp") {
        format!("{prefix}/health")
    } else {
        format!("{trimmed}/health")
    }
}

fn parse_mcp_response_text(raw: &str) -> Result<Value, String> {
    let trimmed = raw.trim();
    if trimmed.starts_with('{') {
        return serde_json::from_str(trimmed)
            .map_err(|e| format!("JSON MCP inválido: {e}"));
    }

    // Handle Streamable HTTP SSE frames (`data: {...}`)
    let mut last_json: Option<Value> = None;
    for line in trimmed.lines() {
        if let Some(payload) = line.strip_prefix("data:") {
            let clean = payload.trim();
            if clean.is_empty() || clean == "[DONE]" {
                continue;
            }
            if let Ok(parsed) = serde_json::from_str::<Value>(clean) {
                last_json = Some(parsed);
            }
        }
    }

    last_json.ok_or_else(|| format!("Resposta MCP inesperada: {trimmed}"))
}

#[tauri::command]
fn get_settings(app: AppHandle) -> AppSettings {
    load_settings_internal(&app)
}

#[tauri::command]
fn save_settings(app: AppHandle, settings: AppSettings) -> Result<AppSettings, String> {
    let path = settings_file_path(&app)?;
    let serialized = serde_json::to_string_pretty(&settings)
        .map_err(|e| format!("Erro ao serializar config: {e}"))?;
    fs::write(path, serialized).map_err(|e| format!("Erro ao gravar config: {e}"))?;
    Ok(settings)
}

#[tauri::command]
async fn check_server_health(mcp_url: String, auth_token: String) -> HealthResult {
    let client = match build_http_client() {
        Ok(c) => c,
        Err(err) => {
            return HealthResult {
                ok: false,
                status_code: 0,
                server: None,
                version: None,
                uptime_sec: None,
                studio_dir: None,
                error: Some(err),
            }
        }
    };

    let url = derive_health_url(&mcp_url);
    let mut req = client.get(&url);
    if !auth_token.trim().is_empty() {
        req = req.bearer_auth(auth_token.trim());
    }

    match req.send().await {
        Ok(resp) => {
            let status_code = resp.status().as_u16();
            match resp.json::<Value>().await {
                Ok(body) => HealthResult {
                    ok: status_code >= 200 && status_code < 300 && body["ok"].as_bool().unwrap_or(false),
                    status_code,
                    server: body["server"].as_str().map(str::to_string),
                    version: body["version"].as_str().map(str::to_string),
                    uptime_sec: body["uptimeSec"].as_u64(),
                    studio_dir: body["studioDir"].as_str().map(str::to_string),
                    error: None,
                },
                Err(err) => HealthResult {
                    ok: false,
                    status_code,
                    server: None,
                    version: None,
                    uptime_sec: None,
                    studio_dir: None,
                    error: Some(format!("Resposta inválida do servidor: {err}")),
                },
            }
        }
        Err(err) => HealthResult {
            ok: false,
            status_code: 0,
            server: None,
            version: None,
            uptime_sec: None,
            studio_dir: None,
            error: Some(format!("Sem conexão com {url}: {err}")),
        },
    }
}

#[tauri::command]
async fn call_mcp_tool(
    app: AppHandle,
    tool_name: String,
    arguments: Value,
) -> Result<Value, String> {
    let settings = load_settings_internal(&app);
    let client = build_http_client()?;

    let mut req = client
        .post(settings.mcp_url.trim())
        .header("Accept", "application/json, text/event-stream")
        .header("Content-Type", "application/json")
        .json(&json!({
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/call",
            "params": {
                "name": tool_name,
                "arguments": arguments
            }
        }));

    if !settings.auth_token.trim().is_empty() {
        req = req.bearer_auth(settings.auth_token.trim());
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("Falha ao chamar {tool_name}: {e}"))?;

    let status = resp.status();
    let raw = resp
        .text()
        .await
        .map_err(|e| format!("Erro ao ler resposta de {tool_name}: {e}"))?;

    if !status.is_success() {
        return Err(format!("HTTP {status} em {tool_name}: {raw}"));
    }

    let envelope = parse_mcp_response_text(&raw)?;
    if let Some(err) = envelope.get("error") {
        return Err(format!("Erro MCP em {tool_name}: {err}"));
    }

    let result = &envelope["result"];
    if let Some(content) = result.get("content").and_then(|c| c.as_array()) {
        for item in content {
            if item["type"] == "text" {
                if let Some(text) = item["text"].as_str() {
                    if let Ok(parsed_inner) = serde_json::from_str::<Value>(text) {
                        return Ok(parsed_inner);
                    }
                    return Ok(json!({ "text": text }));
                }
            }
        }
    }

    Ok(result.clone())
}

#[tauri::command]
fn open_studio_window(app: AppHandle, studio_url: String) -> Result<(), String> {
    let target = studio_url.trim();
    let parsed_url: tauri::Url = target
        .parse()
        .map_err(|e| format!("URL do Remotion Studio inválida ({target}): {e}"))?;

    if let Some(existing) = app.get_webview_window("studio") {
        let _ = existing.show();
        let _ = existing.set_focus();
        return Ok(());
    }

    WebviewWindowBuilder::new(&app, "studio", WebviewUrl::External(parsed_url))
        .title("Remotion Studio (Ao Vivo)")
        .inner_size(1440.0, 900.0)
        .min_inner_size(960.0, 600.0)
        .build()
        .map_err(|e| format!("Falha ao abrir janela do Studio: {e}"))?;

    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let show_item = MenuItem::with_id(app, "show", "Abrir Painel", true, None::<&str>)?;
            let studio_item =
                MenuItem::with_id(app, "studio", "Abrir Remotion Studio", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Sair", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_item, &studio_item, &quit_item])?;

            if let Some(icon) = app.default_window_icon().cloned() {
                let _tray = TrayIconBuilder::new()
                    .icon(icon)
                    .menu(&menu)
                    .tooltip("Antigravity Remotion Director")
                    .on_menu_event(|app, event| match event.id.as_ref() {
                        "show" => {
                            if let Some(w) = app.get_webview_window("main") {
                                let _ = w.show();
                                let _ = w.set_focus();
                            }
                        }
                        "studio" => {
                            let settings = load_settings_internal(app);
                            let _ = open_studio_window(app.clone(), settings.studio_url);
                        }
                        "quit" => {
                            app.exit(0);
                        }
                        _ => {}
                    })
                    .build(app)?;
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_settings,
            save_settings,
            check_server_health,
            call_mcp_tool,
            open_studio_window
        ])
        .run(tauri::generate_context!())
        .expect("error while running Antigravity Remotion Director");
}

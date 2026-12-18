use crate::{active_vault_id, vault, webdav, VaultState};
use serde::Serialize;
use std::sync::{Mutex, RwLock};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};
use tauri_plugin_updater::{Update, UpdaterExt};

pub static SYNC: RwLock<()> = RwLock::new(());
static INSTALL: Mutex<()> = Mutex::new(());
const BETA: &str = "https://github.com/Wilgoy23/Vault/releases/download/beta/latest.json";

#[derive(Serialize)]
pub struct Offer {
    version: String,
    notes: String,
}

fn trusted(url: &tauri::Url) -> bool {
    url.scheme() == "https"
        && url.host_str() == Some("github.com")
        && url
            .path()
            .to_ascii_lowercase()
            .starts_with("/wilgoy23/vault/releases/download/")
        && (url.path().ends_with(".exe") || url.path().ends_with(".msi"))
}

async fn find(app: &AppHandle, beta: bool) -> Result<Option<Update>, String> {
    let mut builder = app.updater_builder().timeout(Duration::from_secs(30));
    if beta {
        builder = builder
            .endpoints(vec![BETA.parse().unwrap()])
            .map_err(|e| e.to_string())?;
    }
    let result = builder.version_comparator(move |current, remote| {
        remote.version > current && (beta || remote.version.pre.is_empty())
    }).build().map_err(|e| e.to_string())?.check().await
        .map_err(|_| "Could not check this channel. Check your connection or try again after a release is published.")?;
    if let Some(item) = &result {
        if !trusted(&item.download_url) || item.signature.trim().is_empty() {
            return Err("Unexpected update source or missing signature.".into());
        }
    }
    Ok(result)
}

#[tauri::command]
pub async fn check_update(window: WebviewWindow, beta: bool) -> Result<Option<Offer>, String> {
    if window.label() != "main" {
        return Err("Main window required".into());
    }
    Ok(find(window.app_handle(), beta).await?.map(|u| Offer {
        version: u.version,
        notes: u.body.unwrap_or_default().chars().take(5000).collect(),
    }))
}

#[tauri::command]
pub async fn install_update(
    window: WebviewWindow,
    beta: bool,
    version: String,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Main window required".into());
    }
    let app = window.app_handle();
    let id = active_vault_id(app).ok_or("No active vault")?;
    let mut update = find(app, beta)
        .await?
        .filter(|u| u.version == version)
        .ok_or("Release changed. Check for updates again.")?;
    update.timeout = Some(Duration::from_secs(300));
    let mut downloaded = 0u64;
    let mut previous = 0;
    let bytes = update
        .download(
            |size, total| {
                downloaded += size as u64;
                if downloaded - previous >= 262144 || total == Some(downloaded) {
                    previous = downloaded;
                    let _ = window.emit("update-progress", (downloaded, total));
                }
            },
            || {},
        )
        .await
        .map_err(|_| "Download or signature verification failed. Nothing was installed.")?;

    let _install = INSTALL
        .try_lock()
        .map_err(|_| "Another installation is in progress.")?;
    let _sync = SYNC
        .try_write()
        .map_err(|_| "Sync is in progress. Retry when it finishes.")?;
    let _ = window.emit("update-installing", ());
    let dir = app
        .path()
        .app_local_data_dir()
        .map_err(|e| e.to_string())?
        .join("backups")
        .join(
            uuid::Uuid::parse_str(&id)
                .map_err(|_| "Invalid vault ID")?
                .to_string(),
        );
    {
        // The folder watcher also holds this mutex. Keep the backup and lock atomic.
        let state = app.state::<VaultState>();
        let mut session = state.try_lock().map_err(|_| "Vault is busy. Try again.")?;
        if active_vault_id(app).as_ref() != Some(&id) {
            return Err("Vault changed. Retry.".into());
        }
        let key = session
            .key
            .as_deref()
            .ok_or("Unlock Vault and try again.")?;
        vault::before_update(key, &dir).map_err(|e| format!("Backup failed. {e}"))?;
        session.key = None;
        session.data = None;
        vault::close_store();
    }
    webdav::on_lock(app);
    let _ = app.emit("vault-locked", ());
    update
        .install(bytes)
        .map_err(|e| format!("Installer could not start. {e}"))?;
    app.restart()
}

#[test]
fn restricts_download_origin() {
    for (url, allowed) in [
        (
            "https://github.com/Wilgoy23/Vault/releases/download/v1/Vault.exe",
            true,
        ),
        (
            "http://github.com/Wilgoy23/Vault/releases/download/v1/Vault.exe",
            false,
        ),
        (
            "https://github.com/other/Vault/releases/download/v1/Vault.exe",
            false,
        ),
        (
            "https://github.com/Wilgoy23/Vault/releases/download/v1/Vault.zip",
            false,
        ),
    ] {
        assert_eq!(trusted(&url.parse().unwrap()), allowed);
    }
}

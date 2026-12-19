//! App-only biometric unlock. The key never passes through the webview.
use std::time::{SystemTime, UNIX_EPOCH};

const DAY: i64 = 86400;
const EXPIRED: &str = "Unlock with your master password and enable biometrics again in Security.";

pub fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |t| t.as_secs() as i64)
}

fn deadline(start: i64, days: i64, time: i64) -> Result<i64, String> {
    if start <= 0 || time < start || !matches!(days, 1 | 7 | 30) {
        return Err(EXPIRED.into());
    }
    start
        .checked_add(days * DAY)
        .filter(|end| *end > time)
        .ok_or_else(|| EXPIRED.into())
}

// Only the Keychain-protected record can authorize a time window.
// A changed or restored preference must never extend it.
fn verify_window(payload: &[u8; 48], hint: i64, time: i64) -> Result<(), String> {
    let start = i64::from_le_bytes(payload[32..40].try_into().unwrap());
    let days = i64::from_le_bytes(payload[40..].try_into().unwrap());
    if deadline(start, days, time)? != hint {
        return Err(EXPIRED.into());
    }
    Ok(())
}

#[cfg(target_os = "ios")]
pub use ios::forget;

#[cfg(target_os = "ios")]
pub mod ios {
    use super::*;
    use crate::{active_vault_id, vault, webdav, VaultState};
    use std::ffi::{c_char, CString};
    use std::sync::Mutex;
    use tauri::{AppHandle, Manager};
    use zeroize::Zeroizing;

    static PROMPT: Mutex<()> = Mutex::new(());
    const BUSY: &str = "Finish the current biometric prompt first.";

    extern "C" {
        fn vault_bio_kind() -> i32;
        fn vault_bio_expiry(id: *const c_char) -> i64;
        fn vault_bio_remove(id: *const c_char) -> bool;
        fn vault_bio_save(id: *const c_char, bytes: *const u8, length: usize, expiry: i64) -> i32;
        fn vault_bio_read(id: *const c_char, bytes: *mut u8, length: usize) -> i32;
    }

    fn account(id: &str) -> Result<CString, String> {
        CString::new(id).map_err(|_| "Invalid vault identifier.".into())
    }

    pub fn forget(id: &str) -> Result<(), String> {
        let id = account(id)?;
        if unsafe { vault_bio_remove(id.as_ptr()) } {
            Ok(())
        } else {
            Err("Could not remove the biometric key. Try again.".into())
        }
    }

    fn current(app: &AppHandle, id: &str) -> Result<(), String> {
        if active_vault_id(app).as_deref() == Some(id) {
            Ok(())
        } else {
            Err("Vault changed. Try again.".into())
        }
    }

    #[derive(serde::Serialize)]
    pub struct Status {
        kind: i32,
        expiry: i64,
    }

    #[tauri::command]
    pub async fn bio_status(app: AppHandle, id: String) -> Result<Status, String> {
        current(&app, &id)?;
        let name = account(&id)?;
        let expiry = unsafe { vault_bio_expiry(name.as_ptr()) };
        Ok(Status {
            kind: unsafe { vault_bio_kind() },
            expiry,
        })
    }

    #[tauri::command]
    pub async fn bio_configure(app: AppHandle, id: String, days: i64) -> Result<(), String> {
        let _prompt = PROMPT.try_lock().map_err(|_| BUSY)?;
        let state = app.state::<VaultState>();
        let mut payload = Zeroizing::new([0u8; 48]);
        let (generation, expiry) = {
            let session = state.lock().unwrap();
            current(&app, &id)?;
            let key = session.key.as_deref().ok_or("Vault locked.")?;
            if days == 0 {
                return forget(&id);
            }
            let expiry = deadline(session.password_at, days, now())?;
            payload[..32].copy_from_slice(key);
            payload[32..40].copy_from_slice(&session.password_at.to_le_bytes());
            payload[40..].copy_from_slice(&days.to_le_bytes());
            (session.generation, expiry)
        };
        let name = account(&id)?;
        match unsafe { vault_bio_save(name.as_ptr(), payload.as_ptr(), payload.len(), expiry) } {
            0 => {}
            1 => return Err("Cancelled".into()),
            _ => return Err("Could not enable biometrics. Check device security settings.".into()),
        }
        let session = state.lock().unwrap();
        if session.generation != generation
            || current(&app, &id).is_err()
            || session.key.as_deref().map(|k| &k[..]) != Some(&payload[..32])
        {
            forget(&id)?;
            return Err("Vault changed during authentication.".into());
        }
        Ok(())
    }

    #[tauri::command]
    pub async fn bio_unlock(app: AppHandle, id: String) -> Result<(), String> {
        let _prompt = PROMPT.try_lock().map_err(|_| BUSY)?;
        let state = app.state::<VaultState>();
        let generation = {
            let session = state.lock().unwrap();
            current(&app, &id)?;
            if session.key.is_some() {
                return Err("Already unlocked.".into());
            }
            session.generation
        };
        let name = account(&id)?;
        let hint = unsafe { vault_bio_expiry(name.as_ptr()) };
        if hint <= now() {
            return Err(EXPIRED.into());
        }
        let mut payload = Zeroizing::new([0u8; 48]);
        match unsafe { vault_bio_read(name.as_ptr(), payload.as_mut_ptr(), payload.len()) } {
            0 => {}
            1 => return Err("Cancelled".into()),
            _ => return Err("Biometrics unavailable. Use your master password.".into()),
        }
        verify_window(&payload, hint, now())?;
        let mut key = Zeroizing::new([0u8; 32]);
        key.copy_from_slice(&payload[..32]);
        {
            let mut session = state.lock().unwrap();
            current(&app, &id)?;
            if session.generation != generation || session.key.is_some() {
                return Err("Cancelled".into());
            }
            let mut data = vault::unlock_with_key(&key).map_err(|_| {
                let _ = forget(&id);
                EXPIRED
            })?;
            let _ = vault::sync(&key, &mut data);
            crate::autofill::refresh(&data);
            session.password_at = 0;
            session.key = Some(key.clone());
            session.data = Some(data);
        }
        webdav::on_unlock(&app, &key);
        Ok(())
    }
}

#[test]
fn expiry_hint_cannot_extend_a_biometric_window() {
    let mut record = [0u8; 48];
    record[32..40].copy_from_slice(&100i64.to_le_bytes());
    record[40..].copy_from_slice(&7i64.to_le_bytes());
    let end = 100 + 7 * DAY;
    assert!(verify_window(&record, end, 101).is_ok());
    assert!(verify_window(&record, end + DAY, 101).is_err());
    assert!(verify_window(&record, end, end).is_err());
}

#[test]
fn expiry_requires_a_recent_password() {
    let start = now();
    for d in [1, 7, 30] {
        let end = start + d * DAY;
        assert_eq!(deadline(start, d, end - 1).unwrap(), end);
        assert!(deadline(start, d, end).is_err());
    }
    assert!(deadline(0, 7, start).is_err());
    assert!(deadline(start, 7, start - 1).is_err());
    assert!(deadline(start, 365, start).is_err());
}

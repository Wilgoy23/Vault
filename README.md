# Vault

A local, end-to-end encrypted password manager for desktop and mobile, built with Tauri 2, React, and Rust.

![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux%20%7C%20iOS%20%7C%20Android-blue)
![Version](https://img.shields.io/badge/version-1.0.0-green)
![License](https://img.shields.io/badge/license-MIT-blue)

---

## Features

### Security
- **AES-256-GCM encryption**: every vault is encrypted at rest with an authenticated cipher, and nothing is ever stored in plaintext
- **Argon2id key derivation**: the master password is stretched with Argon2id before use, which makes brute-force attacks expensive
- **Secure key wiping**: the decryption key is zeroed from memory on lock using the `zeroize` crate
- **Auto-lock**: configurable inactivity timeout, from 1 minute to 1 hour, or never
- **Lock on screen lock or sleep**: the vault locks when the machine goes to sleep, and on Windows also when the screen locks (optional)
- **Lock in the background**: on iOS and Android, the vault locks as soon as the app leaves the foreground
- **Face ID and Touch ID on iOS** unlock the main app after per-vault setup in Settings > Security. The iOS Keychain protects the vault key on this device. The master password remains available as a fallback.
- **Windows Hello quick unlock**: unlock with a fingerprint, face or PIN after the first unlock. Nothing is written to disk, so a cold start still needs the master password
- **Clipboard auto-clear**: copied secrets are wiped from the clipboard after 30 seconds by a system-level clear, which adds no blank history entry
- **Password health**: flags reused passwords, weak passwords, and passwords that haven't changed in over a year
- **Change master password**: re-encrypts the vault under a new password

### Entries
- **TOTP / 2FA codes**: store a base32 secret or paste an `otpauth://` URI. Live 6-digit codes with a countdown are shown in the detail view and in the overlay
- **Password generator**: random passwords, or memorable passphrases built from the EFF short wordlist, with a choice of separator, capitals and digits
- **Password history**: the last 10 passwords of each entry are kept, and any of them can be shown, copied or restored
- **Folders**: organise entries into folders, with rename and delete
- **Favorites and Recently used** show starred logins and logins ordered by the last time a credential was copied. Both views support folder filters and search.
- **Trash** keeps deleted entries in the encrypted vault until you restore or permanently delete them. Undo is also available for a few seconds. Permanent deletion syncs across devices. Existing backups may still contain the entry. Older builds can display trashed logins as active, so update each device before using Trash.
- **Commands** opens from the command button or Ctrl+K (Cmd+K on macOS). Type to filter, use the arrow keys to select an action, and press Enter.
- **Password health** counts affected logins once and lets you filter by reused, weak or older passwords.
- **Email suggestions**: the email field suggests addresses you have already used

### Vaults and sync
- **Multiple vaults**: people sharing a device each keep their own vault, with its own master password and sync settings. Switch from the lock screen, the title bar or Settings; switching always locks the open vault first
- **Sync between devices (optional)**: through a sync folder or a WebDAV server. Changes from each device are merged entry by entry, so edits made offline on two devices both survive. See [Syncing between devices](#syncing-between-devices)
- **Import / Export**: encrypted vault backups, and CSV import from Chrome, Edge, Firefox, Bitwarden, LastPass and other password managers, including on first run before a vault exists
- **Fully local**: no Vault servers, accounts or telemetry. Sync only ever moves the encrypted vault file, through a folder or server you choose

### Desktop
- **Quick-access overlay**: press a global shortcut (default `Ctrl+Shift+P`) to open a floating search window, then copy fields with single keys
- **Configurable overlay shortcut**: change it in Settings → Shortcuts
- **System tray**: lives in the background; use the tray menu to open, lock, or quit
- **Autostart**: optional launch on system boot
- **Themes**: Ocean, Midnight, Forest, Crimson and Slate

### Mobile
- **Native-style phone layout** with tab navigation, tap-to-copy fields, and Android back-button support
- **iOS Password AutoFill**: Vault offers your logins in Safari and in other apps' sign-in fields (optional)

---

## Screenshots

### Lock Screen
![Lock screen with vault switcher](images/lock-screen.png)

### Main Window
![Entry list](images/main-window.png)
![Entry detail with 2FA](images/entry-detail.png)

### Password Generator
![Passphrase generator](images/password-generator.png)

### Password Health
![Password health report](images/password-health.png)

### Settings
![Settings](images/settings.png)
![Sync and vault settings](images/settings-sync.png)

### Quick-Access Overlay
![Overlay search results](images/overlay-search.png)
![Overlay entry detail](images/overlay-detail.png)

### Mobile
<p>
  <img src="images/mobile-list.png" alt="Phone entry list" width="300">
  <img src="images/mobile-detail.png" alt="Phone entry detail" width="300">
</p>

---

## Syncing between devices

Sync is optional and set per vault in Settings → Sync. Either way, only the encrypted vault file leaves the device. The master password and the decryption key never do.

**Sync folder (desktop only).** Keep the vault in a folder that OneDrive, Dropbox, iCloud Drive or Syncthing already keeps in step across your computers. Vault merges other devices' changes as they arrive and folds conflict copies back in automatically.

**WebDAV server (every platform, including iOS and Android).** Vault keeps an encrypted copy of the vault on a WebDAV server and merges it with each device's own copy. Any WebDAV provider works, for example Koofr, Nextcloud, or a NAS:

| Field | Example (Koofr) |
|---|---|
| Server folder | `https://app.koofr.net/dav/Koofr/Vault` |
| Username | your account email |
| Password | an app password created in the provider's account settings |

- Connect the first device from Settings → Sync. On each other device, choose **Open a vault from a WebDAV server…** on the lock screen, then enter the same master password.
- A save is uploaded about a second later, and each device checks for changes every 30 seconds while the vault is unlocked, and again on every unlock. Phones sync only while the app is open.
- The vault works offline and catches up the next time the server is reachable.
- The server must use HTTPS (plain HTTP is allowed only for `localhost`). The WebDAV password is stored on the device, encrypted under the vault key.
- If the master password is changed on one device, the others ask for the new one the next time they sync.

Merging is handled by [folder-crdt](https://github.com/Wilgoy23/folder-crdt): every field carries a hybrid-clock timestamp, so concurrent edits to different fields both survive, and the newest edit wins when two devices change the same field.

---

## Security Model

| Layer | Implementation |
|---|---|
| Key derivation | Argon2id, 64 MiB memory, 3 iterations |
| Encryption | AES-256-GCM (authenticated) |
| Salt | 32 random bytes, generated once per vault |
| Nonce | 12 random bytes, unique per save |
| Storage | A versioned header (format, salt, Argon2 parameters) followed by `nonce ‖ ciphertext` |
| Memory | Master key zeroed with `zeroize` on lock; key derivation and writes run off the UI thread |
| Clipboard | Cleared after 30 s; only Vault's own copy is cleared |
| Quick unlock | Windows Hello wraps the key in process memory only; nothing is stored on disk |
| Sync | Only the encrypted file is transferred; WebDAV requires HTTPS, and its credentials are sealed under the vault key |

The vault file cannot be decrypted without the master password. There is no recovery mechanism: if you forget your master password, the data is unrecoverable.

---

## Tech Stack

**Frontend**
- React 19 + TypeScript 5.8
- Vite 7
- Glassmorphism UI, with no external component library
- Vitest for unit tests

**Backend (Rust)**
- Tauri 2 (desktop, iOS and Android)
- `aes-gcm`: encryption
- `argon2`: key derivation
- `zeroize`: secure memory wiping
- [`folder-crdt`](https://github.com/Wilgoy23/folder-crdt): vault merging, sync folders, and the WebDAV client (`ureq` + `rustls`)
- `arboard`: desktop clipboard access
- `windows`: Windows Hello and screen-lock detection
- `csv`: importing exports from other password managers
- `uuid`, `serde_json`: entry identifiers and serialization

---

## Entry Fields

| Field | Required |
|---|---|
| Name | Yes |
| Email or username | At least one |
| Password | Yes |
| URL | No |
| Notes | No |
| 2FA secret | No |
| Folder | No |

---

## Installation

Download the latest build from the [Releases](../../releases) page.

| Platform | Files |
|---|---|
| Windows | `.exe` (NSIS installer, recommended) or `.msi` |
| macOS | `.dmg` |
| Linux | `.AppImage`, `.deb` or `.rpm` |
| iOS | `_iOS_unsigned.ipa`, to sideload with AltStore, Sideloadly or similar |
| Android | Build from source; see [ANDROID_BUILD.md](ANDROID_BUILD.md) |

---

## Building from Source

**Prerequisites**
- [Node.js](https://nodejs.org) 18+
- [Rust](https://rustup.rs) stable
- [Tauri prerequisites](https://tauri.app/start/prerequisites/) for your platform (on Windows: WebView2 and the MSVC build tools)

```bash
git clone https://github.com/Wilgoy23/vault.git
cd vault
npm install
npm run tauri build
```

Installers are output to `src-tauri/target/release/bundle/`.

For development hot-reload:

```bash
npm run tauri dev
```

Run the tests:

```bash
npm test                              # frontend
cargo test --manifest-path src-tauri/Cargo.toml   # backend
```

**Mobile**
- Android: see [ANDROID_BUILD.md](ANDROID_BUILD.md). Works on Windows, with `npm run tauri android dev` for a connected phone.
- iOS: see [IOS_BUILD.md](IOS_BUILD.md). Needs a Mac, or the GitHub Actions workflow that builds the unsigned `.ipa`.

---

## Keyboard Shortcuts

### Main Window

| Shortcut | Action |
|---|---|
| `Ctrl+Shift+P` | Toggle quick-access overlay (configurable) |
| `J` / `↓` | Select next entry |
| `K` / `↑` | Select previous entry |
| `/` or `Ctrl+F` | Focus search |
| `E` | Edit selected entry |
| `Escape` | Deselect entry |

### Overlay: Search List

| Shortcut | Action |
|---|---|
| `↑` / `↓` | Navigate results |
| `Enter` | Open entry detail |
| `Escape` | Close overlay |

### Overlay: Entry Detail

| Shortcut | Action |
|---|---|
| `Enter` / `P` | Copy password |
| `E` | Copy email |
| `U` | Copy username |
| `T` | Copy 2FA code |
| `V` | Toggle password visibility |
| `Escape` | Back to search |

---

## License

MIT

## Item types and search

Choose a type when adding an entry. Custom items have a type name, protected content, optional URL and notes, tags and a folder. Type is fixed after creation. Only logins appear in password health, quick lookup and iOS AutoFill. Upgrade synced devices before creating non-login items because older clients may display them as logins.

Separate tags with spaces or commas. Combine tags, types, folders and search terms, for example `#work type:secure-note`. Browser lookup and `site:github.com` show exact hostnames first. Logins without URLs can also appear as “Name only” suggestions, such as GitHub (Work). Check the domain before using a suggestion. Protected content and notes stay out of search.

## Desktop backups

In Settings under Backup & import, select daily or weekly backups for the current vault on this device. The default is off. Vault checks on unlock and every 15 minutes while unlocked. The next successful backup keeps the newest 7, 14 or 30 copies, including manual snapshots. Disabling the schedule leaves existing files in place. Keep an independent copy elsewhere for device loss.

To restore, use Import with a snapshot from the displayed directory. Import replaces the active vault. Export the current vault first and retain the password used at the time of the snapshot.

## Optional Windows browser lookup

1. Install a build of Vault containing this feature. In PowerShell from the repository root run `.\\Register-VaultLookup.ps1 -VaultExe "C:\\path\\to\\vault.exe"` with the actual installed executable path. This registers the vault-lookup protocol for the current Windows user.
2. Open `chrome://extensions` or `edge://extensions`, enable developer mode, choose Load unpacked and select the browser-extension directory.
3. On an HTTP or HTTPS page, click the extension and review the hostname. Choose Find in Vault and allow the browser to open Vault. Unlock if prompted.

The extension passes only the hostname. Any application or website can request a lookup via the registered protocol. Vault does not return results to the caller, copy credentials or fill forms. To remove the integration, remove the extension and delete the registry key HKEY_CURRENT_USER\\Software\\Classes\\vault-lookup only if it still points to your Vault installation.

## Windows updates

After installing the first updater-enabled build, open Settings > General or choose Check for updates from the tray. Vault checks GitHub once per day while unlocked and idle. Turn off automatic checks in General to check manually only. The tray can also check while locked. Unlock and check again to install. Version history records the ten most recent versions opened on this device.

Stable uses the latest published regular release. Beta follows the most recently published preview or stable feed and is intended for NSIS installations. Switching channels never downgrades an installation. Until a release with update metadata is published, checks can report that the channel is unavailable.

Choose Update now to download and verify the installer and its version. Finish edits and let sync complete first. Vault verifies an encrypted copy of the active vault in the backup directory shown in Settings > Backup & import, then locks and starts the installer. Each update replaces before-update.enc independently of scheduled backup retention. If needed, use Import and the master password from that date.

### Publishing a Windows update

1. Back up the dedicated signing key securely outside the repository. Set the GitHub Actions repository secret TAURI_SIGNING_PRIVATE_KEY to the contents of the private key file that pairs with the public key in src-tauri/tauri.conf.json. For password-protected keys, also set TAURI_SIGNING_PRIVATE_KEY_PASSWORD. Keep keys out of commits, issues and logs. Ordinary local builds need no signing key.
2. Update RELEASE_NOTES.md and push a version tag such as v2.6.1 or v2.7.0-beta.1 with the workflow changes. Windows builds generate a version-bound signature for each installer. CI verifies the package against the embedded public key and checks that a modified copy fails verification.
3. Review the draft and ensure latest.json and the referenced Windows installer assets are present. Publish the draft manually. Mark beta versions as prereleases. The publication workflow refreshes the beta feed. The repository release assets must be publicly downloadable without authentication.
4. From a previous updater-enabled installation, check for updates and verify the version, notes, backup and restart using a disposable vault. Confirm that the same version is no longer offered.

Updater signatures are separate from Windows Authenticode. The signing key must remain available for future releases. Replacing it without a transition build would require another manual installation.

## Unlocking Vault on iPhone and iPad

Unlock with the master password, then enable Face ID or Touch ID in Settings > Security for the active vault. Choose whether to prompt automatically on launch and return from the background. A manual lock always waits for a tap. Cancelling a prompt leaves password entry available.

The default window lasts seven days from password authentication. You can choose one or thirty days instead. After expiry, use the master password and re-enable biometrics. Changing the interval requires a password-authenticated session. Changing biometric enrollment, replacing a vault from backup or changing its password requires fresh setup.

AutoFill has its own separate key. Enabling quick unlock does not grant the extension access to the vault key.

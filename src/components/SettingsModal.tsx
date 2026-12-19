import { useEffect, useRef, useState } from "react";
import { Palette, Shapes, Shield, Monitor, Database, X, Keyboard, FolderSync, Vault } from "lucide-react";
import { THEMES, Theme, STYLES, UiStyle } from "../themes";
import { listen } from "@tauri-apps/api/event";
import { exportVault, importVault, importCsv, enableAutostart, disableAutostart, changeMasterPassword, autofillStatus, setAutofillEnabled, syncStatus, chooseSyncFolder, joinSyncFolder, stopSync, SyncStatus, switchVault, addVault, renameVault, removeVault, webdavStatus, WebDavStatus, connectWebdav, joinWebdav, cancelWebdavJoin, stopWebdav, syncWebdavNow } from "../api";
import MasterPasswordMeter from "./MasterPasswordMeter";
import ConfirmDialog from "./ConfirmDialog";
import WebDavForm, { boxStyle } from "./WebDavForm";
import { useIsMobile } from "../utils/platform";
import { autoKey, daysKey, biometricStatus, configureBiometrics, labelFor, type BioStatus } from "../utils/biometrics";
import { UpdateSettings, useSettingsUpdateGuard } from "./Updates";
import { BackupSettings } from "./Backups";
import { useVaultList } from "../utils/useVaultList";

type Page = "appearance" | "security" | "sync" | "vaults" | "data" | "general";

const PAGES: { id: Page; label: string; icon: React.ReactNode; desktopOnly?: boolean }[] = [
  { id: "appearance", label: "Appearance", icon: <Palette size={15} strokeWidth={2} /> },
  { id: "security",   label: "Security",   icon: <Shield size={15} strokeWidth={2} /> },
  { id: "sync",       label: "Sync",       icon: <FolderSync size={15} strokeWidth={2} /> },
  { id: "vaults",     label: "Vaults",     icon: <Vault size={15} strokeWidth={2} /> },
  { id: "data",       label: "Backup & import", icon: <Database size={15} strokeWidth={2} /> },
  { id: "general",    label: "General",    icon: <Monitor size={15} strokeWidth={2} />, desktopOnly: true },
];

// The page Settings last showed, so reopening it returns there
let lastPage: Page = "appearance";

const TIMEOUT_OPTIONS = [
  { label: "1 min",  ms: 1 * 60 * 1000 },
  { label: "5 min",  ms: 5 * 60 * 1000 },
  { label: "15 min", ms: 15 * 60 * 1000 },
  { label: "30 min", ms: 30 * 60 * 1000 },
  { label: "1 hour", ms: 60 * 60 * 1000 },
  { label: "Never",  ms: 0 },
];

interface Props {
  themeId: string;
  onThemeChange: (id: string) => void;
  styleId: string;
  onStyleChange: (id: string) => void;
  timeoutMs: number;
  onTimeoutChange: (ms: number) => void;
  autostart: boolean;
  onAutostartChange: (v: boolean) => void;
  lockOnSystem: boolean;
  onLockOnSystemChange: (v: boolean) => Promise<void>;
  helloAvailable: boolean;
  helloEnabled: boolean;
  onHelloChange: (v: boolean) => Promise<void>;
  shortcut: string;
  onShortcutChange: (s: string) => Promise<void>;
  onImported: () => void;
  onCsvImported: () => void;
  /** Runs before a switch locks this vault, to write anything pending */
  onBeforeVaultChange: () => Promise<void>;
  onClose: () => void;
}

export default function SettingsModal({
  themeId, onThemeChange,
  styleId, onStyleChange,
  timeoutMs, onTimeoutChange,
  autostart, onAutostartChange,
  lockOnSystem, onLockOnSystemChange,
  helloAvailable, helloEnabled, onHelloChange,
  shortcut, onShortcutChange,
  onImported, onCsvImported, onBeforeVaultChange, onClose,
}: Props) {
  const handleAutostartToggle = async () => {
    try {
      if (autostart) { await disableAutostart(); onAutostartChange(false); }
      else { await enableAutostart(); onAutostartChange(true); }
    } catch (e) { console.error("Autostart toggle failed:", e); }
  };

  const [helloError, setHelloError] = useState("");

  const handleHelloToggle = async () => {
    setHelloError("");
    try {
      await onHelloChange(!helloEnabled);
    } catch (e: any) {
      const message = e?.toString() ?? "";
      if (!message.includes("Cancelled")) {
        setHelloError(message || "Windows Hello could not be set up.");
      }
    }
  };

  const [autofill, setAutofill] = useState<{ supported: boolean; enabled: boolean; other_vault: string | null }>(
    { supported: false, enabled: false, other_vault: null },
  );
  const [autofillError, setAutofillError] = useState("");

  useEffect(() => {
    autofillStatus().then(setAutofill).catch(() => {});
  }, []);

  const handleAutofillToggle = async () => {
    setAutofillError("");
    const enabled = !autofill.enabled;
    try {
      await setAutofillEnabled(enabled);
      // Turning it on here takes it from whichever vault had it
      setAutofill({ ...autofill, enabled, other_vault: null });
    } catch (e: any) {
      setAutofillError(e?.toString() || "AutoFill could not be set up.");
    }
  };

  const [confirmImport, setConfirmImport] = useState(false);
  const [importError, setImportError] = useState("");
  const [exportStatus, setExportStatus] = useState("");
  const isMobile = useIsMobile();
  const [page, setPageState] = useState<Page>(lastPage);
  const setPage = (p: Page) => { lastPage = p; setPageState(p); };
  const pages = PAGES.filter((p) => !p.desktopOnly || !isMobile);
  // A desktop-only page remembered from before the platform was known
  const current = pages.some((p) => p.id === page) ? page : "appearance";
  useSettingsUpdateGuard(current !== "general");

  useEffect(() => {
    if (confirmImport) return; // the confirm dialog handles its own Escape
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmImport, onClose]);

  const handleExport = async () => {
    setExportStatus("");
    try {
      if (await exportVault() && isMobile) {
        // No save dialog on mobile — the backup lands in the Files app
        setExportStatus("Saved to Files → Vault → vault-backup.enc");
      }
    } catch (e) { console.error("Export failed:", e); }
  };

  const handleImport = async () => {
    setConfirmImport(false);
    setImportError("");
    try { if (await importVault()) onImported(); }
    catch (e: any) { setImportError(e?.toString() ?? "Import failed."); }
  };

  return (
    <div
      className="sheet-backdrop scrim"
      style={{
        position: "fixed", inset: 0,
        padding: "env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)",
        display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100,
      }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      {/* A fixed height, so switching pages doesn't resize the dialog */}
      <div className="panel modal sheet" style={{
        borderRadius: "var(--radius-lg)", width: "min(720px, calc(100vw - 24px))",
        height: "min(540px, calc(100vh - 24px))", maxHeight: "100%",
        overflow: "hidden", display: "flex", flexDirection: "column",
      }}>
        {/* Header */}
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "18px 22px 14px",
          borderBottom: "1px solid var(--border)", flexShrink: 0,
        }}>
          <span style={{ fontWeight: 600, fontSize: "15px" }}>Settings</span>
          <button className="btn-icon" onClick={onClose} style={{ width: "28px", height: "28px" }}>
            <X size={14} strokeWidth={2} />
          </button>
        </div>

        {isMobile && (
          <nav className="m-chips settings-tabs" aria-label="Settings sections">
            {pages.map((p) => (
              <button
                key={p.id}
                className={`m-chip${current === p.id ? " active" : ""}`}
                onClick={() => setPage(p.id)}
                aria-current={current === p.id ? "page" : undefined}
              >
                {p.label}
              </button>
            ))}
          </nav>
        )}

        <div style={{ display: "flex", flex: 1, minHeight: 0 }}>
        {!isMobile && (
          <nav className="settings-nav" aria-label="Settings sections">
            {pages.map((p) => (
              <button
                key={p.id}
                className={`settings-nav-item${current === p.id ? " active" : ""}`}
                onClick={() => setPage(p.id)}
                aria-current={current === p.id ? "page" : undefined}
              >
                {p.icon}
                <span>{p.label}</span>
              </button>
            ))}
          </nav>
        )}

        {/* The current page; only it scrolls */}
        <div key={current} style={{ overflowY: "auto", flex: 1, minWidth: 0, padding: isMobile ? "4px 16px 24px" : "20px 24px" }}>

          {current === "appearance" && <>
          <Section icon={<Shapes size={13} strokeWidth={2} />} label="Style">
            <div className="swatch-grid wide">
              {STYLES.map((style) => (
                <StyleSwatch
                  key={style.id}
                  uiStyle={style}
                  active={styleId === style.id}
                  onSelect={() => onStyleChange(style.id)}
                />
              ))}
            </div>
            <p style={{ fontSize: "12px", color: "var(--muted)", marginTop: "10px", lineHeight: 1.45 }}>
              {(STYLES.find((s) => s.id === styleId) ?? STYLES[0]).description}.
            </p>
          </Section>

          <Divider />

          <Section icon={<Palette size={13} strokeWidth={2} />} label="Colours">
            {(["dark", "light"] as const).map((mode) => (
              <div key={mode} style={{ marginBottom: mode === "dark" ? "14px" : 0 }}>
                <div style={{ fontSize: "11.5px", color: "var(--muted)", marginBottom: "8px" }}>
                  {mode === "dark" ? "Dark" : "Light"}
                </div>
                <div className="swatch-grid">
                  {THEMES.filter((t) => t.mode === mode).map((theme) => (
                    <ThemeSwatch
                      key={theme.id}
                      theme={theme}
                      active={themeId === theme.id}
                      onSelect={() => onThemeChange(theme.id)}
                    />
                  ))}
                </div>
              </div>
            ))}
          </Section>
          </>}

          {current === "security" && (
          <Section icon={<Shield size={13} strokeWidth={2} />} label="Security">
            <Row label="Auto-lock">
              <select
                value={timeoutMs}
                onChange={(e) => onTimeoutChange(Number(e.target.value))}
                style={{ width: "140px" }}
              >
                {TIMEOUT_OPTIONS.map((o) => (
                  <option key={o.ms} value={o.ms}>
                    {o.label === "Never" ? "Never" : `After ${o.label}`}
                  </option>
                ))}
              </select>
            </Row>
            {/* Polling for the secure desktop is desktop-only; mobile locks
                whenever the app leaves the foreground instead (App.tsx) */}
            {!isMobile && (
              <Row label="Lock on screen lock or sleep">
                <Toggle
                  active={lockOnSystem}
                  onToggle={() => { onLockOnSystemChange(!lockOnSystem).catch(() => {}); }}
                />
              </Row>
            )}
            {isMobile && <BiometricSettings />}
            {/* Only offered where Hello is actually enrolled */}
            {helloAvailable && (
              <Row label="Quick unlock with Windows Hello">
                <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "4px" }}>
                  <Toggle active={helloEnabled} onToggle={handleHelloToggle} />
                  {helloError && <span className="error" style={{ fontSize: "11px" }}>{helloError}</span>}
                </div>
              </Row>
            )}
            {/* iOS only, and only in builds that carry the extension's App Group */}
            {autofill.supported && (
              <Row label="Password AutoFill">
                <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "4px" }}>
                  <Toggle active={autofill.enabled} onToggle={handleAutofillToggle} />
                  {autofillError && <span className="error" style={{ fontSize: "11px" }}>{autofillError}</span>}
                  {autofill.enabled && !autofillError && (
                    <span style={{ fontSize: "11px", opacity: 0.7, textAlign: "right" }}>
                      Also turn on Vault in iOS Settings → General → AutoFill &amp; Passwords
                    </span>
                  )}
                  {autofill.other_vault && !autofillError && (
                    <span style={{ fontSize: "11px", opacity: 0.7, textAlign: "right" }}>
                      AutoFill shows &ldquo;{autofill.other_vault}&rdquo;. Turning it on here switches it to this vault.
                    </span>
                  )}
                </div>
              </Row>
            )}
            <ChangeMasterPassword />
          </Section>
          )}

          {/* Desktop-only: autostart + global overlay shortcut don't exist on mobile */}
          {current === "general" && !isMobile && (
            <>
              <Section icon={<Monitor size={13} strokeWidth={2} />} label="System">
                <Row label="Launch on startup">
                  <Toggle active={autostart} onToggle={handleAutostartToggle} />
                </Row>
              </Section>

              <Divider />

              <UpdateSettings />
              <Divider />
              <Section icon={<Keyboard size={13} strokeWidth={2} />} label="Shortcuts">
                <Row label="Open overlay">
                  <KeybindRecorder value={shortcut} onChange={onShortcutChange} />
                </Row>
              </Section>
            </>
          )}

          {current === "data" && (
          <Section icon={<Database size={13} strokeWidth={2} />} label="Backup & import">
            <Row label="Vault backup">
              <div style={{ display: "flex", gap: "8px" }}>
                <button className="btn-ghost" style={{ fontSize: "13px", padding: "6px 14px" }} onClick={handleExport} title="Save an encrypted backup">
                  Export
                </button>
                <button className="btn-ghost" style={{ fontSize: "13px", padding: "6px 14px" }} onClick={() => { setImportError(""); setConfirmImport(true); }} title="Restore from an encrypted backup">
                  Import
                </button>
              </div>
            </Row>
            {exportStatus && <p style={{ margin: "0 0 12px", fontSize: "12px", color: "var(--success)" }}>{exportStatus}</p>}
            {importError && <p className="error" style={{ margin: "0 0 12px", fontSize: "12px" }}>{importError}</p>}
            {!isMobile && <BackupSettings />}
            <CsvImportRow onImported={onCsvImported} />
          </Section>
          )}

          {current === "sync" && <SyncSection />}

          {current === "vaults" && <VaultsSection beforeChange={onBeforeVaultChange} />}

        </div>
        </div>
      </div>

      {confirmImport && (
        <ConfirmDialog
          title="Replace current vault?"
          message="Importing a backup replaces your current vault and locks the app. Your existing vault is saved as vault.enc.bak first, and you'll unlock with the backup's master password."
          confirmLabel="Import backup"
          danger
          onConfirm={handleImport}
          onCancel={() => setConfirmImport(false)}
        />
      )}
    </div>
  );
}

/** "just now", "5 min ago", or the time of day */
function syncedAgo(secs: number): string {
  const ago = Date.now() / 1000 - secs;
  if (ago < 60) return "just now";
  if (ago < 3600) return `${Math.floor(ago / 60)} min ago`;
  return new Date(secs * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/** A vault syncs one way at a time: a sync folder (desktop only) or a WebDAV
 *  server (everywhere). Each shows only while the other isn't in use. */
function SyncSection() {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [dav, setDav] = useState<WebDavStatus | null>(null);
  // Which password form is open: the folder's vault, or the server form
  const [joining, setJoining] = useState(false);
  const [davForm, setDavForm] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Re-renders "x min ago"
  const [, setTick] = useState(0);

  const refreshFolder = () => syncStatus().then(setStatus).catch(() => {});
  const refreshDav = () => webdavStatus().then(setDav).catch(() => {});
  useEffect(() => {
    refreshFolder();
    refreshDav();
    const unlisten = listen("webdav-status", () => { refreshDav(); });
    const timer = setInterval(() => setTick((n) => n + 1), 30_000);
    return () => { unlisten.then((f) => f()); clearInterval(timer); };
  }, []);

  if (!status || !dav) return null;

  const run = async (action: () => Promise<void>) => {
    setError("");
    setBusy(true);
    try { await action(); }
    catch (e: any) { setError(e?.toString() ?? "Something went wrong."); }
    finally { setBusy(false); }
  };

  const handleChoose = () => run(async () => {
    const result = await chooseSyncFolder();
    if (result === "needs_password") setJoining(true);
    else if (result === "moved") await refreshFolder();
  });

  // The entry lists reload on the "vault-changed" event the backend sends
  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      if (dav.awaiting_join || dav.password_changed) await joinWebdav(password);
      else await joinSyncFolder(password);
      setPassword("");
      setJoining(false);
      await Promise.all([refreshFolder(), refreshDav()]);
    });
  };

  const handleCancelJoin = () => {
    if (dav.awaiting_join) cancelWebdavJoin().then(refreshDav).catch(() => {});
    setJoining(false);
    setPassword("");
    setError("");
  };

  const handleStop = () => run(async () => {
    await stopSync();
    await refreshFolder();
  });

  const handleConnect = async (url: string, username: string, accountPassword: string) => {
    const result = await connectWebdav(url, username, accountPassword);
    setDavForm(false);
    await refreshDav();
    if (result === "needs_password") setPassword("");
  };

  const handleStopDav = () => run(async () => {
    await stopWebdav();
    await refreshDav();
  });

  const handleSyncNow = () => run(async () => {
    await syncWebdavNow();
    await refreshDav();
  });

  const hint: React.CSSProperties = { fontSize: "11px", color: "var(--muted-dim)", lineHeight: 1.5, margin: "-4px 0 0" };
  const small: React.CSSProperties = { fontSize: "13px", padding: "6px 14px" };
  const mono: React.CSSProperties = { fontSize: "12px", fontFamily: "var(--mono)", color: "var(--muted)", margin: "-4px 0 10px", wordBreak: "break-all" };

  const usingDav = dav.configured || dav.awaiting_join;
  const showFolder = status.supported && !usingDav;
  const showDav = !status.folder;
  // The folder's join form, or the server's: one master password form
  const davJoin = dav.awaiting_join || dav.password_changed;
  const joinOpen = joining || davJoin;

  return (
    <>
      <Section icon={<FolderSync size={13} strokeWidth={2} />} label="Sync">
        {showFolder && (
          <>
            <Row label="Sync folder">
              {status.folder ? (
                <button className="btn-ghost" style={small} onClick={handleStop} disabled={busy}>
                  Stop syncing
                </button>
              ) : (
                <button className="btn-ghost" style={small} onClick={handleChoose} disabled={busy || joinOpen || davForm}>
                  Choose folder…
                </button>
              )}
            </Row>
            {status.folder && <p style={mono}>{status.folder}</p>}
          </>
        )}

        {showDav && (
          <>
            <Row label="WebDAV server">
              {dav.configured ? (
                <button className="btn-ghost" style={small} onClick={handleStopDav} disabled={busy}>
                  Stop syncing
                </button>
              ) : (
                <button className="btn-ghost" style={small} onClick={() => { setDavForm(true); setError(""); }} disabled={busy || joinOpen || davForm}>
                  Set up…
                </button>
              )}
            </Row>
            {dav.configured && (
              <>
                <p style={mono}>{dav.username} · {dav.url}</p>
                <div style={{ display: "flex", alignItems: "center", gap: "10px", margin: "-2px 0 12px", fontSize: "12px" }}>
                  <span style={{ flex: 1, color: dav.error ? "var(--danger)" : "var(--muted)", lineHeight: 1.45 }}>
                    {dav.error ?? (dav.last_sync ? `Synced ${syncedAgo(dav.last_sync)}` : "Waiting to sync…")}
                  </span>
                  {!dav.password_changed && (
                    <>
                      {dav.error && (
                        <button className="btn-ghost" style={{ fontSize: "12px", padding: "4px 10px" }} onClick={() => setDavForm(true)} disabled={busy || davForm}>
                          Reconnect…
                        </button>
                      )}
                      <button className="btn-ghost" style={{ fontSize: "12px", padding: "4px 10px" }} onClick={handleSyncNow} disabled={busy}>
                        {busy ? "Syncing…" : "Sync now"}
                      </button>
                    </>
                  )}
                </div>
              </>
            )}
          </>
        )}

        {davForm && (
          <WebDavForm
            intro={dav.configured
              ? "Enter the account password again. Your vault stays as it is."
              : <>The folder on your server to keep the vault in, such as a Nextcloud or Koofr folder. Use an <strong>app password</strong> if your provider offers them.</>}
            submitLabel={dav.configured ? "Reconnect" : "Connect"}
            busyLabel="Connecting…"
            initialUrl={dav.url ?? undefined}
            initialUsername={dav.username ?? undefined}
            onSubmit={handleConnect}
            onCancel={() => setDavForm(false)}
          />
        )}

        {joinOpen && (
          <form onSubmit={handleJoin} style={boxStyle}>
            <p style={{ fontSize: "12.5px", lineHeight: 1.5, margin: 0 }}>
              {dav.password_changed
                ? "This vault's master password was changed on another device. Enter the new one to keep syncing; after that, you unlock with it here too."
                : `This ${davJoin ? "server folder" : "folder"} already has a vault. Enter its master password to merge this device's entries into it. After that, you unlock with that password here too.`}
            </p>
            <input
              type="password"
              placeholder={dav.password_changed ? "New master password" : "Master password of the synced vault"}
              value={password}
              onChange={(e) => { setPassword(e.target.value); setError(""); }}
              autoFocus
            />
            <div style={{ display: "flex", gap: "8px" }}>
              <button type="submit" className="btn-primary" disabled={busy || !password} style={{ flex: 1, fontSize: "13px", padding: "8px" }}>
                {busy ? "Merging…" : "Merge and sync"}
              </button>
              {!dav.password_changed && (
                <button type="button" className="btn-ghost" onClick={handleCancelJoin} style={{ fontSize: "13px", padding: "8px 14px" }}>
                  Cancel
                </button>
              )}
            </div>
          </form>
        )}

        {error && <p className="error" style={{ margin: "0 0 12px", fontSize: "12px" }}>{error}</p>}

        <p style={hint}>
          {status.folder
            ? "Stopping keeps a copy of the vault on this device. The synced copy stays in the folder for your other devices."
            : dav.configured
            ? "Your vault stays on this device and works offline; the server keeps an encrypted copy that each device merges with its own. Stopping leaves that copy for your other devices."
            : status.supported
            ? "Keep your vault in a folder that OneDrive, Dropbox, iCloud Drive or Syncthing syncs, or on a WebDAV server such as Nextcloud or Koofr, then set up the same on your other devices. Vault merges changes from each one. Only the encrypted file leaves this device."
            : "Keep an encrypted copy of your vault on a WebDAV server such as Nextcloud or Koofr, then set up the same on your other devices. Vault merges changes from each one. Only the encrypted file leaves this device."}
        </p>
      </Section>
    </>
  );
}

/** The vaults on this device: rename or remove the open one, switch to
 *  another, or add one. Switching and adding lock this vault. */
function VaultsSection({ beforeChange }: { beforeChange: () => Promise<void> }) {
  const list = useVaultList();
  const [renaming, setRenaming] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!list) return null;
  const active = list.vaults.find((v) => v.id === list.active);
  const others = list.vaults.filter((v) => v.id !== list.active);

  const run = async (action: () => Promise<void>) => {
    setError("");
    setBusy(true);
    try { await action(); }
    catch (e: any) { setError(e?.toString() ?? "Something went wrong."); }
    finally { setBusy(false); }
  };

  const closeForm = () => { setRenaming(false); setAdding(false); setName(""); setError(""); };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      if (renaming) {
        await renameVault(list.active, name);
      } else {
        await beforeChange();
        await addVault(name);
      }
      closeForm();
    });
  };

  const handleSwitch = (id: string) => run(async () => {
    await beforeChange();
    await switchVault(id);
  });

  const handleRemove = () => {
    setConfirmRemove(false);
    run(async () => {
      await beforeChange();
      await removeVault(list.active);
    });
  };

  const small: React.CSSProperties = { fontSize: "13px", padding: "6px 14px" };
  const hint: React.CSSProperties = { fontSize: "11px", color: "var(--muted-dim)", lineHeight: 1.5, margin: "-4px 0 0" };

  return (
    <>
      <Section icon={<Vault size={13} strokeWidth={2} />} label="Vaults">
        <Row label={active ? `Open: ${active.name}` : "Open vault"}>
          <button
            className="btn-ghost"
            style={small}
            onClick={() => { closeForm(); setRenaming(true); setName(active?.name ?? ""); }}
            disabled={busy}
          >
            Rename
          </button>
        </Row>

        {others.map((v) => (
          <Row key={v.id} label={v.exists ? v.name : `${v.name} (not set up)`}>
            <button className="btn-ghost" style={small} onClick={() => handleSwitch(v.id)} disabled={busy}>
              Switch
            </button>
          </Row>
        ))}

        {(renaming || adding) ? (
          <form
            onSubmit={handleSubmit}
            style={{
              display: "flex", flexDirection: "column", gap: "10px",
              padding: "14px", marginBottom: "12px",
              background: "var(--well-bg)", boxShadow: "var(--well-shadow)",
              border: "var(--well-border)", borderRadius: "var(--r-md)",
            }}
          >
            {adding && (
              <p style={{ fontSize: "12.5px", lineHeight: 1.5, margin: 0 }}>
                A new vault has its own master password and entries. This vault locks, and
                you set the new one's password next.
              </p>
            )}
            <input
              placeholder={adding ? "Name, e.g. Work" : "Vault name"}
              value={name}
              onChange={(e) => { setName(e.target.value); setError(""); }}
              maxLength={40}
              autoFocus
            />
            <div style={{ display: "flex", gap: "8px" }}>
              <button type="submit" className="btn-primary" disabled={busy || !name.trim()} style={{ flex: 1, fontSize: "13px", padding: "8px" }}>
                {renaming ? "Save name" : "Add and switch"}
              </button>
              <button type="button" className="btn-ghost" onClick={closeForm} style={{ fontSize: "13px", padding: "8px 14px" }}>
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <div style={{ display: "flex", gap: "8px", marginBottom: "12px" }}>
            <button className="btn-ghost" style={small} onClick={() => { closeForm(); setAdding(true); }} disabled={busy}>
              Add vault…
            </button>
            {others.length > 0 && (
              <button
                className="btn-ghost"
                style={{ ...small, color: "var(--danger)" }}
                onClick={() => setConfirmRemove(true)}
                disabled={busy}
              >
                Remove this vault…
              </button>
            )}
          </div>
        )}

        {error && <p className="error" style={{ margin: "0 0 12px", fontSize: "12px" }}>{error}</p>}

        <p style={hint}>
          Each vault has its own master password, so people sharing this device keep their
          passwords apart. Only one vault is open at a time.
        </p>
      </Section>

      {confirmRemove && active && (
        <ConfirmDialog
          title={`Remove “${active.name}”?`}
          message={active.synced
            ? "This deletes the vault from this device. The synced copy stays in your sync folder or on your server for your other devices. Export a backup first if you might want it here again."
            : "This permanently deletes the vault and every entry in it from this device. Export a backup first if you might need it again."}
          confirmLabel="Remove vault"
          danger
          onConfirm={handleRemove}
          onCancel={() => setConfirmRemove(false)}
        />
      )}
    </>
  );
}

function CsvImportRow({ onImported }: { onImported: () => void }) {
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const handleImport = async () => {
    setStatus("");
    setError("");
    setBusy(true);
    try {
      const report = await importCsv();
      if (report) {
        const entries = `${report.imported} ${report.imported === 1 ? "entry" : "entries"}`;
        setStatus(report.skipped > 0
          ? `Imported ${entries} · ${report.skipped} row${report.skipped === 1 ? "" : "s"} skipped`
          : `Imported ${entries}`);
        if (report.imported > 0) onImported();
      }
    } catch (e: any) {
      setError(e?.toString() ?? "Import failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Row label="CSV import">
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          {status && (
            <span style={{ fontSize: "12.5px", color: "var(--success)" }}>{status}</span>
          )}
          <button
            className="btn-ghost"
            style={{ fontSize: "13px", padding: "6px 14px" }}
            onClick={handleImport}
            disabled={busy}
            title="Import logins from a browser or password manager CSV export"
          >
            {busy ? "Importing…" : "Import…"}
          </button>
        </div>
      </Row>
      {error && <p className="error" style={{ margin: "0 0 12px", fontSize: "12px" }}>{error}</p>}
      <p style={{ fontSize: "11px", color: "var(--muted-dim)", lineHeight: 1.5, margin: "-4px 0 0" }}>
        Supports Chrome, Edge, Firefox, Bitwarden and LastPass exports.
        Delete the CSV file afterwards — it contains your passwords in plain text.
      </p>
    </>
  );
}

function BiometricSettings() {
  const vaults = useVaultList();
  return vaults?.active ? <BiometricOptions key={vaults.active} id={vaults.active} /> : null;
}

function BiometricOptions({ id }: { id: string }) {
  const [status, setStatus] = useState<BioStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [days, setDays] = useState(() => Number(localStorage.getItem(daysKey(id))) || 7);
  const [auto, setAuto] = useState(() => localStorage.getItem(autoKey(id)) !== "off");
  useEffect(() => {
    const refresh = () => { void biometricStatus(id).then(setStatus).catch(() => setError("Cannot check device security.")); };
    refresh();
    window.addEventListener("biometrics-changed", refresh);
    return () => window.removeEventListener("biometrics-changed", refresh);
  }, [id]);
  if (!status) return error ? <p className="error">{error}</p> : null;
  const enabled = status.expiry * 1000 > Date.now();
  async function configure(value: number) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await configureBiometrics(id, value);
      if (value) {
        localStorage.setItem(daysKey(id), String(value));
        setDays(value);
      }
    } catch (e) {
      if (!String(e).includes("Cancelled")) setError(String(e));
    } finally {
      setStatus(await biometricStatus(id).catch(() => null));
      setBusy(false);
    }
  }
  return <>
    <Row label={"Unlock with " + labelFor(status.kind)}>
      <Toggle active={enabled} onToggle={() => void configure(enabled ? 0 : days)} />
    </Row>
    {enabled && <Row label="Prompt automatically">
      <Toggle active={auto} onToggle={() => {
        localStorage.setItem(autoKey(id), auto ? "off" : "on");
        setAuto(!auto);
      }}/>
    </Row>}
    {enabled && <Row label="Require master password">
      <select disabled={busy} value={days} onChange={e => void configure(Number(e.target.value))}>
        <option value={1}>Every day</option>
        <option value={7}>Every 7 days</option>
        <option value={30}>Every 30 days</option>
      </select>
    </Row>}
    <p style={{fontSize:12,lineHeight:1.5,marginBlock:8}} role="status">
      {busy ? "Waiting for authentication..." : !status.kind ? "Set up biometrics and allow access in iOS Settings."
        : enabled ? "Enabled for this vault on this device until " + new Date(status.expiry * 1000).toLocaleString() + ". Re-enable after entering your master password."
        : "Enable after unlocking with your master password. Vault locks in the background."}
    </p>
    {error && <p className="error" role="alert">{error}</p>}
  </>;
}

function ChangeMasterPassword() {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const currentRef = useRef<HTMLInputElement>(null);

  const reset = () => { setCurrent(""); setNext(""); setConfirm(""); setError(""); };

  const toggle = () => {
    reset();
    setDone(false);
    setOpen((o) => !o);
    if (!open) setTimeout(() => currentRef.current?.focus(), 0);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (next.length < 8) { setError("New password must be at least 8 characters."); return; }
    if (next !== confirm) { setError("New passwords don't match."); return; }
    setSaving(true);
    try {
      await changeMasterPassword(current, next);
      window.dispatchEvent(new Event("biometrics-changed"));
      reset();
      setOpen(false);
      setDone(true);
    } catch (err: any) {
      setError(err?.toString() ?? "Failed to change password.");
      currentRef.current?.focus();
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Row label="Master password">
        {done && !open && (
          <span style={{ fontSize: "12.5px", color: "var(--success)", marginRight: "10px" }}>
            Password updated
          </span>
        )}
        <button className="btn-ghost" style={{ fontSize: "13px", padding: "6px 14px" }} onClick={toggle}>
          {open ? "Cancel" : "Change…"}
        </button>
      </Row>
      {open && (
        <form
          onSubmit={handleSubmit}
          style={{
            display: "flex", flexDirection: "column", gap: "10px",
            padding: "14px", marginBottom: "12px",
            background: "var(--well-bg)", boxShadow: "var(--well-shadow)",
            border: "var(--well-border)", borderRadius: "var(--r-md)",
          }}
        >
          <input
            ref={currentRef}
            type="password"
            placeholder="Current password"
            value={current}
            onChange={(e) => { setCurrent(e.target.value); setError(""); }}
            autoFocus
          />
          <input
            type="password"
            placeholder="New password"
            value={next}
            onChange={(e) => { setNext(e.target.value); setError(""); }}
          />
          <MasterPasswordMeter password={next} />
          <input
            type="password"
            placeholder="Confirm new password"
            value={confirm}
            onChange={(e) => { setConfirm(e.target.value); setError(""); }}
          />
          {error && <p className="error" style={{ margin: 0, fontSize: "12px" }}>{error}</p>}
          <button
            type="submit"
            className="btn-primary"
            disabled={saving || !current || !next || !confirm}
            style={{ fontSize: "13px", padding: "8px" }}
          >
            {saving ? "Updating…" : "Update password"}
          </button>
        </form>
      )}
    </>
  );
}

function Section({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: "4px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "14px" }}>
        <span style={{ color: "var(--accent)" }}>{icon}</span>
        <span style={{ fontSize: "11px", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--muted)" }}>
          {label}
        </span>
      </div>
      {children}
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "12px" }}>
      <span style={{ fontSize: "14px", color: "var(--text)" }}>{label}</span>
      {children}
    </div>
  );
}

function Divider() {
  return <div style={{ borderTop: "1px solid var(--border)", margin: "18px 0" }} />;
}

function ThemeSwatch({ theme, active, onSelect }: { theme: Theme; active: boolean; onSelect: () => void }) {
  return (
    <button
      onClick={onSelect}
      style={{ background: "transparent", border: "none", boxShadow: "none", padding: 0, cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", gap: "6px" }}
    >
      <div style={{
        width: "48px", height: "48px", borderRadius: "min(12px, var(--r-lg))",
        background: theme.bg,
        border: active ? `2px solid ${theme.accent}` : "2px solid var(--border)",
        boxShadow: active ? `0 0 14px ${theme.accent}55` : "none",
        display: "flex", alignItems: "center", justifyContent: "center",
        transition: "border-color 0.15s, box-shadow 0.15s",
        position: "relative", overflow: "hidden",
      }}>
        <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: "10px", background: theme.accent, opacity: 0.85 }} />
        {active && (
          <div style={{ position: "absolute", top: "6px", width: "8px", height: "8px", borderRadius: "50%", background: theme.accent, boxShadow: `0 0 6px ${theme.accent}` }} />
        )}
      </div>
      <span style={{ fontSize: "11px", color: active ? "var(--accent)" : "var(--muted)", fontWeight: active ? 600 : 400, transition: "color 0.15s" }}>
        {theme.name}
      </span>
    </button>
  );
}

/** A miniature of each style, drawn in the current colours */
function StyleSwatch({ uiStyle, active, onSelect }: { uiStyle: UiStyle; active: boolean; onSelect: () => void }) {
  return (
    <button
      onClick={onSelect}
      title={uiStyle.description}
      aria-pressed={active}
      style={{ background: "transparent", border: "none", boxShadow: "none", padding: 0, cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", gap: "6px", minWidth: 0 }}
    >
      <div className={"style-swatch sw-" + uiStyle.id + (active ? " active" : "")}>
        <div className="sw-card"><div className="sw-pill" /></div>
      </div>
      <span style={{ fontSize: "11px", color: active ? "var(--accent)" : "var(--muted)", fontWeight: active ? 600 : 400, transition: "color 0.15s", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "100%" }}>
        {uiStyle.name}
      </span>
    </button>
  );
}

function KeybindRecorder({ value, onChange }: { value: string; onChange: (s: string) => Promise<void> }) {
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState("");
  const btnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!recording) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      // Keep Escape from also closing the Settings modal
      e.stopPropagation();
      if (e.key === "Escape") { setRecording(false); return; }
      const isModifierOnly = ["Control", "Alt", "Shift", "Meta"].includes(e.key);
      if (isModifierOnly) return;
      const mods = [
        e.ctrlKey  && "Ctrl",
        e.altKey   && "Alt",
        e.shiftKey && "Shift",
        e.metaKey  && "Meta",
      ].filter(Boolean) as string[];
      const key = e.code
        .replace(/^Key/, "")
        .replace(/^Digit/, "")
        .replace(/^Arrow/, "Arrow");
      // A bare key (or Shift+key) as a global hotkey would swallow normal typing
      const isFunctionKey = /^F([1-9]|1[0-9]|2[0-4])$/.test(key);
      if (!e.ctrlKey && !e.altKey && !e.metaKey && !isFunctionKey) {
        setError("Include Ctrl, Alt or Win — or use an F-key.");
        return;
      }
      setRecording(false);
      onChange([...mods, key].join("+"))
        .then(() => setError(""))
        .catch((err) => setError(err?.toString() ?? "Could not set shortcut."));
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [recording, onChange]);

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "4px" }}>
    <button
      ref={btnRef}
      className="btn-ghost"
      onClick={() => { setError(""); setRecording(true); }}
      style={{
        fontSize: "12.5px", padding: "5px 14px",
        fontFamily: "var(--mono)", minWidth: "130px",
        borderColor: recording ? "var(--accent)" : undefined,
        color: recording ? "var(--accent)" : undefined,
        boxShadow: recording ? "0 0 0 3px var(--accent-tint)" : undefined,
      }}
    >
      {recording ? "Press keys…" : value}
    </button>
    {error && <span className="error" style={{ fontSize: "11.5px", maxWidth: "220px", textAlign: "right" }}>{error}</span>}
    </div>
  );
}

function Toggle({ active, onToggle }: { active: boolean; onToggle: () => void }) {
  return (
    <button
      onClick={onToggle}
      role="switch"
      aria-checked={active}
      className={active ? "toggle on" : "toggle"}
    >
      <div className="toggle-knob" />
    </button>
  );
}

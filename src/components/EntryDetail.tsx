import { Star } from "lucide-react";
import { secretLabel, hasChanges } from "../utils/entries";
import { useEffect, useRef, useState } from "react";
import { Copy, Check, Eye, EyeOff, Pencil, Trash2, X, Save, ShieldCheck, History, ChevronDown } from "lucide-react";
import { Entry, Folder } from "../types";
import { updateEntry, writeClipboardText, scheduleClipboardClear, markEntryUsed } from "../api";
import { generateTOTP, totpSecondsLeft } from "../utils/totp";
import { passwordStrength, STRENGTH_LABELS } from "../utils/password";
import PasswordInput from "./PasswordInput";
import { useIsMobile } from "../utils/platform";
import TotpSecretInput from "./TotpSecretInput";

interface Props {
  onFavorite: (entry: Entry) => void;
  onDirty: (dirty: boolean) => void;
  guard: (action: () => void) => void;
  entry: Entry;
  folders: Folder[];
  onUpdated: (entry: Entry) => void;
  onDeleted: (id: string) => void;
  editTrigger?: number;
}

const AV_CLASSES = [
  "av-blue", "av-purple", "av-green", "av-red", "av-orange",
  "av-cyan", "av-pink", "av-yellow", "av-teal", "av-indigo",
];
function avatarClass(name: string) {
  const code = (name.charCodeAt(0) || 0) + (name.charCodeAt(1) || 0);
  return AV_CLASSES[code % AV_CLASSES.length];
}

function useClipboard(entryId: string) {
  const [copied, setCopied] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const copy = async (key: string, value: string) => {
    await writeClipboardText(value);
    // Feeds the overlay's recently-used ordering; failure is non-fatal
    markEntryUsed(entryId).catch(() => {});
    setCopied(key);
    setTimeout(() => setCopied(null), 1500);

    // The actual clear is handled by the Rust backend on a background
    // thread, so it still fires even if this window is hidden/unfocused
    // and the JS countdown below gets throttled.
    scheduleClipboardClear(30).catch(() => {});

    if (timerRef.current) clearInterval(timerRef.current);
    setCountdown(30);
    timerRef.current = setInterval(() => {
      setCountdown(prev => {
        if (prev === null || prev <= 1) {
          clearInterval(timerRef.current!);
          timerRef.current = null;
          return null;
        }
        return prev - 1;
      });
    }, 1000);
  };

  useEffect(() => () => { if (timerRef.current) clearInterval(timerRef.current); }, []);

  return { copied, copy, countdown };
}

function CopyBtn({ id, value, copied, onCopy }: {
  id: string; value: string; copied: string | null; onCopy: (id: string, val: string) => void;
}) {
  const done = copied === id;
  return (
    <button
      className={`btn-action ${done ? "copied" : ""}`}
      onClick={(e) => { e.stopPropagation(); onCopy(id, value); }}
      title={done ? "Copied!" : "Copy"}
    >
      {done ? <Check size={11} strokeWidth={2.5} /> : <Copy size={11} strokeWidth={2} />}
    </button>
  );
}

function StrengthBars({ score }: { score: number }) {
  const colors = ["s1", "s2", "s3", "s4"];
  return (
    <div className="pw-strength" title={STRENGTH_LABELS[score]}>
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className={`pw-bar ${i <= score ? colors[score - 1] : ""}`} />
      ))}
    </div>
  );
}

function TotpDisplay({ secret, copied, onCopy }: {
  secret: string; copied: string | null; onCopy: (id: string, val: string) => void;
}) {
  const [code, setCode] = useState("------");
  const [secsLeft, setSecsLeft] = useState(30);

  useEffect(() => {
    let mounted = true;
    const update = async () => {
      if (!mounted) return;
      const [newCode, secs] = await Promise.all([generateTOTP(secret), Promise.resolve(totpSecondsLeft())]);
      if (mounted) { setCode(newCode); setSecsLeft(secs); }
    };
    update();
    const iv = setInterval(update, 1000);
    return () => { mounted = false; clearInterval(iv); };
  }, [secret]);

  const danger = secsLeft <= 5;
  const pct = (secsLeft / 30) * 100;

  return (
    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
      <span style={{
        fontFamily: "var(--mono)", fontSize: "17px", letterSpacing: "0.18em", fontWeight: 600,
        color: danger ? "var(--danger)" : "var(--fg-mid)",
        transition: "color 0.3s",
      }}>
        {code.slice(0, 3)}&thinsp;{code.slice(3)}
      </span>
      {/* Arc-style countdown ring */}
      <svg width="22" height="22" viewBox="0 0 22 22" style={{ flexShrink: 0 }}>
        <circle cx="11" cy="11" r="8" fill="none" className="ring-track" strokeWidth="2.5" />
        <circle
          cx="11" cy="11" r="8" fill="none"
          stroke={danger ? "var(--danger)" : "var(--accent)"}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray={`${2 * Math.PI * 8}`}
          strokeDashoffset={`${2 * Math.PI * 8 * (1 - pct / 100)}`}
          transform="rotate(-90 11 11)"
          style={{ transition: "stroke-dashoffset 1s linear, stroke 0.3s" }}
        />
        <text x="11" y="14.5" textAnchor="middle" fontSize="6.5" fontWeight="700"
          fill={danger ? "var(--danger)" : "var(--muted)"}>
          {secsLeft}
        </text>
      </svg>
      <CopyBtn id="totp" value={code} copied={copied} onCopy={onCopy} />
    </div>
  );
}

/** Compact relative age, e.g. "3d ago". */
function timeAgo(unixSecs: number): string {
  const secs = Math.floor(Date.now() / 1000 - unixSecs);
  if (secs < 60) return "just now";
  if (secs < 3600) return `${Math.floor(secs / 60)}m ago`;
  if (secs < 86400) return `${Math.floor(secs / 3600)}h ago`;
  return `${Math.floor(secs / 86400)}d ago`;
}

/** Past passwords, newest first, each restorable. Restoring is just another
 *  password change: the current one is pushed onto the history in turn. */
function PasswordHistory({ entry, copied, onCopy, onRestore }: {
  entry: Entry;
  copied: string | null;
  onCopy: (id: string, val: string) => void;
  onRestore: (password: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState<number | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const history = entry.password_history ?? [];

  // Collapse and forget any revealed password when switching entries
  useEffect(() => {
    setOpen(false);
    setShown(null);
    setConfirming(null);
  }, [entry.id]);

  if (history.length === 0) return null;

  const newestFirst = history.map((p, i) => ({ ...p, i })).reverse();

  const restore = async (password: string) => {
    setBusy(true);
    try {
      await onRestore(password);
      setShown(null);
      setConfirming(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ marginTop: "14px" }}>
      <button
        className="btn-ghost"
        onClick={() => setOpen((o) => !o)}
        style={{
          display: "flex", alignItems: "center", gap: "6px",
          fontSize: "12px", padding: "5px 8px", color: "var(--muted)",
        }}
      >
        <History size={12} strokeWidth={2} />
        Password history ({history.length})
        <ChevronDown
          size={12}
          strokeWidth={2}
          style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform 0.15s" }}
        />
      </button>

      {open && (
        <div className="field-card" style={{ marginTop: "8px" }}>
          {newestFirst.map((past) => (
            <div key={past.i} className="field-row">
              <span className="field-label-col" style={{ fontVariantNumeric: "tabular-nums" }}>
                {timeAgo(past.replaced_at)}
              </span>
              <div className="field-divider-v" />
              <div className="field-body">
                <span className="field-val mono">
                  {shown === past.i ? past.password : "●".repeat(Math.min(past.password.length, 20))}
                </span>
                <button
                  className="btn-action"
                  onClick={() => setShown(shown === past.i ? null : past.i)}
                  title={shown === past.i ? "Hide" : "Show"}
                >
                  {shown === past.i ? <EyeOff size={12} strokeWidth={2} /> : <Eye size={12} strokeWidth={2} />}
                </button>
                <CopyBtn id={`history-${past.i}`} value={past.password} copied={copied} onCopy={onCopy} />
                <button
                  className="btn-ghost"
                  disabled={busy}
                  onClick={() => (confirming === past.i ? restore(past.password) : setConfirming(past.i))}
                  onBlur={() => setConfirming((c) => (c === past.i ? null : c))}
                  title="Make this the current password again"
                  style={{
                    fontSize: "11px", padding: "3px 8px",
                    color: confirming === past.i ? "var(--accent)" : "var(--muted)",
                  }}
                >
                  {confirming === past.i ? "Confirm" : "Restore"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ClipboardBanner({ countdown }: { countdown: number | null }) {
  if (countdown === null) return null;
  return (
    <div className="clip-banner" style={{
      display: "flex", alignItems: "center", gap: "12px",
      padding: "8px 16px",
      flexShrink: 0,
    }}>
      <span style={{ fontSize: "12px", color: "var(--muted)", whiteSpace: "nowrap" }}>
        Clipboard clears in {countdown}s
      </span>
      <div className="progress-track" style={{ flex: 1, height: "2px", borderRadius: "1px", overflow: "hidden" }}>
        <div style={{
          height: "100%", background: "var(--accent)", borderRadius: "1px",
          width: `${(countdown / 30) * 100}%`,
          transition: "width 1s linear",
        }} />
      </div>
    </div>
  );
}

export default function EntryDetail({ onFavorite, onDirty, guard, entry, folders, onUpdated, onDeleted, editTrigger }: Props) {
  const [editing, setEditing] = useState(false);
  const [revealedId, setRevealedId] = useState<string | null>(null);
  const showPassword = revealedId === entry.id;
  const [form, setForm] = useState({ ...entry });
  const [error, setError] = useState("");

  const dirty = editing && hasChanges(form, entry);
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { copied, copy, countdown } = useClipboard(entry.id);
  const isMobile = useIsMobile();

  // Phones: tapping anywhere on a field copies it, not just the small button
  const tapToCopy = (id: string, value?: string) =>
    isMobile && !editing && value ? { onClick: () => copy(id, value), className: "field-body tap-copy" } : {};

  useEffect(() => {
    if (editTrigger && editTrigger > 0) setEditing(true);
  }, [editTrigger]);

  // Reset form when entry changes
  useEffect(() => {
    setRevealedId(null);
    setForm({ ...entry });
    setEditing(false);
    setError("");
    setConfirmDelete(false);
  }, [entry.id]);

  const handleSave = async () => {
    setError("");
    if (!form.name.trim() || !form.password.trim()) {
      setError("Name and protected content are required.");
      return;
    }
    if (!form.category && !form.email.trim() && !form.username?.trim()) {
      setError("Enter an email or a username.");
      return;
    }
    try {
      // The backend returns the saved entry, so the password history and
      // timestamps it maintains don't have to be guessed at here
      const saved = await updateEntry({
        id: entry.id,
        name: form.name,
        info: { category: form.category?.trim() || "", tags: form.tags?.trim() || "" },
        username: form.username || undefined,
        email: form.email,
        password: form.password,
        url: form.url || undefined,
        notes: form.notes || undefined,
        folderId: form.folder_id || undefined,
        totpSecret: form.totp_secret || undefined,
      });
      onUpdated(saved);
      setEditing(false);
    } catch (err: any) {
      setError(err?.toString() ?? "Failed to save.");
    }
  };

  // Restoring is a normal password change, so the one being replaced is
  // pushed onto the history like any other.
  const handleRestore = async (password: string) => {
    setError("");
    try {
      const saved = await updateEntry({
        id: entry.id,
        name: entry.name,
        username: entry.username || undefined,
        email: entry.email,
        password,
        url: entry.url || undefined,
        notes: entry.notes || undefined,
        folderId: entry.folder_id || undefined,
        totpSecret: entry.totp_secret || undefined,
      });
      onUpdated(saved);
    } catch (err: any) {
      setError(err?.toString() ?? "Failed to restore that password.");
    }
  };

  // Actual deletion is deferred by the parent so it can offer Undo
  const handleDelete = () => {
    if (!confirmDelete) { setConfirmDelete(true); return; }
    onDeleted(entry.id);
  };

  const currentFolder = folders.find((f) => f.id === entry.folder_id);
  const avClass = avatarClass(entry.name);
  const strength = passwordStrength(entry.password);


  return (
    <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
      <div style={{ flex: 1, padding: isMobile ? "8px 16px 24px" : "22px 26px 20px", overflowY: "auto", display: "flex", flexDirection: "column" }}>

        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "22px", flexShrink: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            <div className={`detail-av-lg avatar ${avClass}`}>
              {entry.name.charAt(0).toUpperCase()}
            </div>
            <div>
              <div style={{ fontSize: "22px", fontWeight: 700, color: "var(--text)", letterSpacing: "-0.03em", lineHeight: 1.05 }}>
                {entry.name}
              </div>
              <div className="detail-meta-row">
                {entry.url && <><span>{entry.url.replace(/^https?:\/\//, "")}</span><div className="detail-meta-dot" /></>}
                {currentFolder && <><span>{currentFolder.name}</span><div className="detail-meta-dot" /></>}
                <span>Updated {timeAgo(entry.updated_at)}</span>
              </div>
            </div>
          </div>
          <div style={{ display: "flex", gap: "5px" }}>
            {!editing ? (
              <>
                <button className="btn-icon" aria-pressed={!!entry.favorite}
                  title={entry.favorite ? "Remove from favorites" : "Add to favorites"}
                  onClick={() => onFavorite(entry)}>
                  <Star size={16} fill={entry.favorite ? "var(--accent)" : "none"} />
                </button>
                <button className="btn-icon" onClick={() => { setEditing(true); setConfirmDelete(false); setForm({ ...entry }); }} title="Edit (E)">
                  <Pencil size={14} strokeWidth={2} />
                </button>
                <button
                  className={`btn-icon ${confirmDelete ? "danger" : ""}`}
                  onClick={handleDelete}
                  title={confirmDelete ? "Click again to move to trash" : "Move to trash"}
                  style={{ color: confirmDelete ? "var(--danger)" : undefined }}
                >
                  <Trash2 size={14} strokeWidth={2} />
                </button>
              </>
            ) : (
              <>
                <button className="btn-icon" onClick={() => guard(() => { setEditing(false); setForm({ ...entry }); setError(""); })} title="Cancel">
                  <X size={14} strokeWidth={2} />
                </button>
                <button
                  className="btn-primary"
                  onClick={handleSave}
                  style={{ height: "30px", padding: "0 12px", fontSize: "12.5px", fontWeight: 600, display: "flex", alignItems: "center", gap: "5px" }}
                >
                  <Save size={12} strokeWidth={2} />
                  Save
                </button>
              </>
            )}
          </div>
        </div>

        {/* Field card */}
        <div className="field-card">

          {/* Name */}
          <div className={`field-row${editing ? " editing" : ""}`}>
            <span className="field-label-col">Name</span>
            <div className="field-divider-v" />
            <div className="field-body">
              {editing
                ? <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                : <span className="field-val">{entry.name}</span>
              }
            </div>
          </div>

          <div className="field-row item-meta">
            <span className="field-label-col">Type</span>
            <div className="field-body">{entry.category || "Login"}</div>
          </div>
          <div className="field-row item-meta">
            <span className="field-label-col">Tags</span>
            <div className="field-body">{editing
              ? <input placeholder="Work, travel" value={form.tags ?? ""} onChange={e => setForm({...form, tags: e.target.value})} />
              : entry.tags || "None"}</div>
          </div>
          {!entry.category && <>
          <div className={`field-row${editing ? " editing" : ""}`}>
            <span className="field-label-col">Username</span>
            <div className="field-divider-v" />
            <div className="field-body" {...tapToCopy("username", entry.username)}>
              {editing
                ? <input value={form.username ?? ""} onChange={(e) => setForm({ ...form, username: e.target.value })} placeholder="Optional" />
                : <>
                    <span className="field-val">{entry.username || <span className="field-val muted">—</span>}</span>
                    {entry.username && <CopyBtn id="username" value={entry.username} copied={copied} onCopy={copy} />}
                  </>
              }
            </div>
          </div>

          {/* Email */}
          <div className={`field-row${editing ? " editing" : ""}`}>
            <span className="field-label-col">Email</span>
            <div className="field-divider-v" />
            <div className="field-body" {...tapToCopy("email", entry.email)}>
              {editing
                ? <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="Optional if username is set" />
                : <>
                    <span className="field-val">{entry.email || <span className="field-val muted">—</span>}</span>
                    {entry.email && <CopyBtn id="email" value={entry.email} copied={copied} onCopy={copy} />}
                  </>
              }
            </div>
          </div>

          </>}
          <div className={`field-row${editing ? " editing" : ""}`}>
            <span className="field-label-col">{secretLabel(entry.category)}</span>
            <div className="field-divider-v" />
            <div className="field-body" {...tapToCopy("password", entry.password)}>
              {editing
                ? secretLabel(entry.category) === "Content"
                  ? <textarea rows={5} spellCheck={false} value={form.password} onChange={e => setForm({...form, password: e.target.value})} />
                  : <PasswordInput value={form.password} onChange={(v) => setForm({ ...form, password: v })} />
                : <>
                    <span className="field-val mono protected-content">
                      {showPassword ? entry.password : "●".repeat(Math.min(entry.password.length, 20))}
                    </span>
                    {!entry.category && <StrengthBars score={strength} />}
                    <button className="btn-action" onClick={(e) => { e.stopPropagation(); setRevealedId(showPassword ? null : entry.id); }} title={showPassword ? "Hide" : "Show"}>
                      {showPassword ? <EyeOff size={12} strokeWidth={2} /> : <Eye size={12} strokeWidth={2} />}
                    </button>
                    <CopyBtn id="password" value={entry.password} copied={copied} onCopy={copy} />
                  </>
              }
            </div>
          </div>

          {/* URL */}
          <div className={`field-row${editing ? " editing" : ""}`}>
            <span className="field-label-col">URL</span>
            <div className="field-divider-v" />
            <div className="field-body">
              {editing
                ? <input value={form.url ?? ""} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://…" />
                : <>
                    {entry.url
                      ? <span className="field-val link">{entry.url}</span>
                      : <span className="field-val muted">—</span>
                    }
                    {entry.url && <CopyBtn id="url" value={entry.url} copied={copied} onCopy={copy} />}
                  </>
              }
            </div>
          </div>

          {/* Notes */}
          <div className={`field-row${editing ? " editing" : ""}`} style={editing ? { height: "auto", alignItems: "flex-start", paddingTop: "10px", paddingBottom: "10px" } : {}}>
            <span className="field-label-col" style={editing ? { paddingTop: "6px" } : {}}>Notes</span>
            <div className="field-divider-v" />
            <div className="field-body">
              {editing
                ? <textarea value={form.notes ?? ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={2} style={{ resize: "vertical" }} placeholder="Optional" />
                : <span className="field-val" style={{ whiteSpace: "pre-wrap" }}>
                    {entry.notes || <span className="field-val muted">—</span>}
                  </span>
              }
            </div>
          </div>

          {!entry.category && <>
          <div className={`field-row${editing ? " editing" : ""}`}>
            <span className="field-label-col" style={{ display: "flex", alignItems: "center", gap: "4px" }}>
              <ShieldCheck size={10} strokeWidth={2.5} style={{ flexShrink: 0 }} />
              2FA
            </span>
            <div className="field-divider-v" />
            <div className="field-body">
              {editing
                ? <TotpSecretInput
                    value={form.totp_secret ?? ""}
                    onChange={(v) => setForm((f) => ({ ...f, totp_secret: v }))}
                    placeholder="Base32 secret or otpauth:// link (optional)"
                  />
                : entry.totp_secret
                  ? <TotpDisplay secret={entry.totp_secret} copied={copied} onCopy={copy} />
                  : <span className="field-val muted">—</span>
              }
            </div>
          </div>

          </>}
          {folders.length > 0 && (
            <div className={`field-row${editing ? " editing" : ""}`}>
              <span className="field-label-col">Folder</span>
              <div className="field-divider-v" />
              <div className="field-body">
                {editing
                  ? <select value={form.folder_id ?? ""} onChange={(e) => setForm({ ...form, folder_id: e.target.value || undefined })}>
                      <option value="">No folder</option>
                      {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                    </select>
                  : <span className="field-val">{currentFolder?.name || <span className="field-val muted">—</span>}</span>
                }
              </div>
            </div>
          )}

        </div>

        {!editing && (
          !entry.category && <PasswordHistory entry={entry} copied={copied} onCopy={copy} onRestore={handleRestore} />
        )}

        {error && <p className="error" style={{ marginTop: "12px" }}>{error}</p>}
      </div>

      <ClipboardBanner countdown={countdown} />
    </div>
  );
}

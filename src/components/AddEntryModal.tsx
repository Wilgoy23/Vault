import { secretLabel, hasChanges } from "../utils/entries";
import { useEffect, useMemo, useState } from "react";
import { X, ShieldCheck } from "lucide-react";
import { addEntry } from "../api";
import { Entry, Folder } from "../types";
import PasswordInput from "./PasswordInput";
import TotpSecretInput from "./TotpSecretInput";

interface Props {
  onDirty: (dirty: boolean) => void;
  folders: Folder[];
  entries?: Entry[];
  defaultFolderId?: string;
  onAdded: (entry: Entry) => void;
  onClose: () => void;
}

export default function AddEntryModal({ onDirty, folders, entries = [], defaultFolderId, onAdded, onClose }: Props) {
  const emailSuggestions = useMemo(
    () => [...new Set(entries.map((e) => e.email).filter(Boolean))].sort(),
    [entries]
  );
  const usernameSuggestions = useMemo(
    () => [...new Set(entries.map((e) => e.username).filter((u): u is string => !!u))].sort(),
    [entries]
  );
  const [form, setForm] = useState({
    category: "", tags: "", name: "", username: "", email: "", password: "", url: "", notes: "",
    folder_id: defaultFolderId ?? "", totp_secret: "",
  });
  const [custom, setCustom] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const dirty = hasChanges(form, { folder_id: defaultFolderId });
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (loading || e.key !== "Escape" || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, loading]);

  const set = (key: keyof typeof form) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setForm({ ...form, [key]: e.target.value });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (custom && (!form.category.trim() || form.category.trim().toLowerCase() === "login")) {
      setError("Choose a custom type name other than Login.");
      return;
    }
    if (!form.name.trim() || !form.password.trim()) {
      setError("Name and protected content are required.");
      return;
    }
    if (!form.category && !form.email.trim() && !form.username.trim()) {
      setError("Enter an email or a username.");
      return;
    }
    setLoading(true);
    try {
      const entry = await addEntry({
        name: form.name,
        info: { category: form.category?.trim() || "", tags: form.tags?.trim() || "" },
        username: form.category ? undefined : form.username || undefined,
        email: form.category ? "" : form.email,
        password: form.password,
        url: form.url || undefined,
        notes: form.notes || undefined,
        folderId: form.folder_id || undefined,
        totpSecret: form.category ? undefined : form.totp_secret || undefined,
      });
      onAdded(entry);
    } catch (err: any) {
      setError(err?.toString() ?? "Failed to add entry.");
    } finally {
      setLoading(false);
    }
  };

  const labelStyle: React.CSSProperties = {
    color: "var(--muted)", fontSize: "11px", fontWeight: 600,
    textTransform: "uppercase", letterSpacing: "0.06em",
    marginBottom: "4px", display: "block",
  };

  return (
    <div
      className="sheet-backdrop scrim"
      style={{
        position: "fixed", inset: 0,
        padding: "env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)",
        display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100,
      }}
      onClick={(e) => { if (!loading && e.target === e.currentTarget) onClose(); }}
    >
      <div className="panel modal sheet" style={{
        borderRadius: "var(--radius-lg)", padding: "0", width: "min(420px, calc(100vw - 24px))",
        display: "flex", flexDirection: "column", maxHeight: "min(90vh, 100%)",
      }}>
        {/* Header */}
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "18px 20px 14px",
          borderBottom: "1px solid var(--border)",
          flexShrink: 0,
        }}>
          <span style={{ fontWeight: 600, fontSize: "15px" }}>Add entry</span>
          <button className="btn-icon" disabled={loading} onClick={onClose} style={{ width: "28px", height: "28px" }}>
            <X size={14} strokeWidth={2} />
          </button>
        </div>

        {/* Form body */}
        <form
          onSubmit={handleSubmit}
          style={{ display: "flex", flexDirection: "column", gap: "14px", padding: "18px 20px 20px", overflowY: "auto" }}
        >
          <label style={labelStyle}>Item type
            <select value={custom ? "custom" : form.category} onChange={e => {
              setCustom(e.target.value === "custom");
              setForm({ ...form, category: e.target.value === "custom" ? "" : e.target.value });
            }}>
              <option value="">Login</option><option>Secure note</option><option>Wi-Fi</option>
              <option>Software license</option><option value="custom">Custom</option>
            </select>
          </label>
          {custom && <input aria-label="Custom type" placeholder="Type name" maxLength={48} value={form.category} onChange={set("category")} />}
          <div>
            <label style={labelStyle}>Name</label>
            <input placeholder="e.g. GitHub" value={form.name} onChange={set("name")} autoFocus />
          </div>
          {!custom && !form.category && <><div>
            <label style={labelStyle}>Username <span style={{ opacity: 0.5, fontWeight: 400, textTransform: "none", letterSpacing: 0 }}>(optional)</span></label>
            <input placeholder="Username" value={form.username} onChange={set("username")} list="username-suggestions" autoComplete="off" />
            {usernameSuggestions.length > 0 && (
              <datalist id="username-suggestions">
                {usernameSuggestions.map((u) => <option key={u} value={u} />)}
              </datalist>
            )}
          </div>
          <div>
            <label style={labelStyle}>Email</label>
            <input placeholder="email@example.com" type="email" value={form.email} onChange={set("email")} list="email-suggestions" autoComplete="off" />
            {emailSuggestions.length > 0 && (
              <datalist id="email-suggestions">
                {emailSuggestions.map((em) => <option key={em} value={em} />)}
              </datalist>
            )}
          </div>
          </>}
          <div>
            <label style={labelStyle}>{secretLabel(custom ? "custom" : form.category)}</label>
            {custom || form.category === "Secure note"
              ? <textarea rows={5} spellCheck={false} value={form.password} onChange={set("password")} />
              : <PasswordInput value={form.password} onChange={(v) => setForm({ ...form, password: v })} />}
          </div>
          <div>
            <label style={labelStyle}>URL <span style={{ opacity: 0.5, fontWeight: 400, textTransform: "none", letterSpacing: 0 }}>(optional)</span></label>
            <input placeholder="https://…" value={form.url} onChange={set("url")} />
          </div>
          <div>
            <label style={labelStyle}>Notes <span style={{ opacity: 0.5, fontWeight: 400, textTransform: "none", letterSpacing: 0 }}>(optional)</span></label>
            <textarea placeholder="Notes…" value={form.notes} onChange={set("notes")} rows={2} style={{ resize: "vertical" }} />
          </div>
          {!custom && !form.category && <div>
            <label style={labelStyle}>
              <ShieldCheck size={11} strokeWidth={2.5} style={{ display: "inline", verticalAlign: "middle", marginRight: "4px" }} />
              2FA secret <span style={{ opacity: 0.5, fontWeight: 400, textTransform: "none", letterSpacing: 0 }}>(optional)</span>
            </label>
            <TotpSecretInput
              value={form.totp_secret}
              onChange={(v) => setForm((f) => ({ ...f, totp_secret: v }))}
              onMeta={({ issuer, account }) =>
                // An otpauth URI names the service — use it if the form is still blank
                setForm((f) => ({ ...f, name: f.name || issuer || account || f.name }))
              }
            />
          </div>
          }
          <label style={labelStyle}>Tags<input placeholder="Work, travel" value={form.tags} onChange={set("tags")} /></label>
          {folders.length > 0 && (
            <div>
              <label style={labelStyle}>Folder</label>
              <select
                value={form.folder_id}
                onChange={set("folder_id")}
              >
                <option value="">No folder</option>
                {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
            </div>
          )}
          {error && <p className="error">{error}</p>}
          <div style={{ display: "flex", gap: "8px", marginTop: "2px" }}>
            <button type="button" className="btn-ghost" disabled={loading} onClick={onClose} style={{ flex: 1 }}>Cancel</button>
            <button type="submit" className="btn-primary" disabled={loading} style={{ flex: 1 }}>
              {loading ? "Saving…" : "Add entry"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { useVaultList } from "../utils/useVaultList";

type Status = { latest: number | null; count: number; directory: string };
const key = (id: string) => "vault.backup." + id;
function preferences(id: string) {
  const [period, limit] = (localStorage.getItem(key(id)) || "").split(",").map(Number);
  return { interval: [86400, 604800].includes(period) ? period : 0,
    keep: [7, 14, 30].includes(limit) ? limit : 7 };
}

function snapshot(id: string, interval: number | null) {
  return invoke<Status>("backup_status", { id, interval, keep: preferences(id).keep });
}

export function useBackups(id: string | undefined, notify: (message: string) => void) {
  useEffect(() => {
    if (!id) return;
    const check = () => {
      const { interval } = preferences(id);
      if (interval) snapshot(id, interval).catch(() => notify("Automatic backup failed. Check your backup settings and disk space."));
    };
    check();
    const timer = window.setInterval(check, 900000);
    return () => window.clearInterval(timer);
  }, [id, notify]);
}

export function BackupSettings() {
  const list = useVaultList();
  return list?.active ? <Schedule key={list.active} id={list.active} /> : null;
}

function Schedule({ id }: { id: string }) {
  const [prefs, setPrefs] = useState(() => preferences(id));
  const [status, setStatus] = useState<Status>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function refresh(interval: number | null) {
    setBusy(true);
    setError("");
    try { setStatus(await snapshot(id, interval)); }
    catch (e) { setError(String(e)); }
    finally { setBusy(false); }
  }
  useEffect(() => { void refresh(null); }, [id]);
  function update(next: typeof prefs) {
    localStorage.setItem(key(id), [next.interval, next.keep].join(","));
    setPrefs(next);
    void refresh(next.interval || null);
  }
  return <div style={{ fontSize: 13, lineHeight: 1.6, paddingBlock: 12 }}>
    <strong>Encrypted backups on this device</strong>
    <div style={{display:"flex", gap:10, alignItems:"end", flexWrap:"wrap"}}>
      <label>Schedule<select disabled={busy} value={prefs.interval}
        onChange={e => update({...prefs, interval: Number(e.target.value)})}>
        <option value={0}>Off</option><option value={86400}>Daily</option><option value={604800}>Weekly</option>
      </select></label>
      <label>Keep<select disabled={busy} value={prefs.keep}
        onChange={e => update({...prefs, keep: Number(e.target.value)})}>
        {[7,14,30].map(n => <option key={n} value={n}>{n} copies</option>)}
      </select></label>
      <button className="btn-ghost" disabled={busy} onClick={() => refresh(0)}>Back up now</button>
    </div>
    <p>Runs while unlocked and catches up on unlock. Each new backup removes copies beyond the limit.</p>
    {status && <div role="status">{status.latest ? status.count + " saved. Latest " + new Date(status.latest * 1000).toLocaleString() : "No backups yet"}
      <div style={{userSelect:"text", overflowWrap:"anywhere"}}>{status.directory}</div>
    </div>}
    {error && <div role="alert" className="error">{error}</div>}
    <p>Use Import to restore a copy with the master password from that date.</p>
  </div>;
}

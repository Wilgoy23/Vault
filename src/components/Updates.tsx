import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getPlatform } from "../utils/platform";
import { updateDue, progressText } from "../utils/updates";

type Offer = { version: string; notes: string };
type Mode = "locked" | "busy" | "ready";
type Controls = {
  version: string;
  last: number;
  automatic: boolean;
  beta: boolean;
  change: (automatic: boolean, beta: boolean) => void;
  check: (manual: boolean) => void;
};
const ControlsContext = createContext<Controls | null>(null);
const SettingsBusy = createContext<(busy: boolean) => void>(() => {});
export function useSettingsUpdateGuard(busy: boolean) {
  const report = useContext(SettingsBusy);
  useLayoutEffect(() => {
    report(busy);
    return () => report(false);
  }, [busy, report]);
}

const ModeContext = createContext<(mode: Mode) => void>(() => {});
const stamp = (beta: boolean) => "update.last." + (beta ? "beta" : "stable");

export function useUpdateGuard(blocked: boolean) {
  const report = useContext(ModeContext);
  useLayoutEffect(() => {
    report(blocked ? "busy" : "ready");
    return () => report("locked");
  }, [blocked, report]);
}

function versionHistory(): { version: string; seen: number }[] {
  try {
    const rows = JSON.parse(localStorage.getItem("update.history") || "[]");
    return Array.isArray(rows) ? rows.filter(r => typeof r?.version === "string" && Number.isFinite(r.seen)) : [];
  } catch { return []; }
}

export function UpdateSettings() {
  const controls = useContext(ControlsContext);
  if (!controls) return null;
  const { version, last, automatic, beta, change, check } = controls;
  return <section style={{display:"grid", gap:12, fontSize:13, paddingBlock:16}}>
    <strong>Updates · Vault {version}</strong>
    <label style={{display:"flex",gap:8,alignItems:"center"}}>
      <input style={{width:"auto"}} type="checkbox" checked={automatic}
        onChange={e => change(e.target.checked, beta)} />Check daily on this device
    </label>
    <label>Release channel
      <select value={beta ? "beta" : "stable"} onChange={e => change(automatic, e.target.value === "beta")}>
        <option value="stable">Stable</option><option value="beta">Beta</option>
      </select>
    </label>
    {beta && <small>Preview releases may have bugs. Switching back waits for a newer stable release.</small>}
    <span>{last ? "Last successful check " + new Date(last).toLocaleString() : "No successful checks yet"}</span>
    <button className="btn-ghost" onClick={() => check(true)}>Check for updates</button>
    <details><summary>Version history on this device</summary>
      {versionHistory().map(({version, seen}) => <div key={seen}>Vault {version} &middot; First opened {new Date(seen).toLocaleDateString()}</div>)}
    </details>
  </section>;
}

export function UpdateProvider({children}: {children: ReactNode}) {
  const [version, setVersion] = useState("");
  const [mainMode, setMode] = useState<Mode>("locked");
  const [settingsBusy, setSettingsBusy] = useState(false);
  const mode = mainMode === "ready" && settingsBusy ? "busy" : mainMode;
  const [automatic, setAutomatic] = useState(() => localStorage.getItem("update.auto") !== "off");
  const [beta, setBeta] = useState(() => localStorage.getItem("update.channel") === "beta");
  const [last, setLast] = useState(() => Number(localStorage.getItem(stamp(beta))) || 0);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [message, setMessage] = useState("");
  const [visible, show] = useState(false);
  const [installing, setInstalling] = useState(false);
  const checking = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const channel = useRef(beta);

  useEffect(() => {
    void getPlatform().then(async p => {
      if (p !== "windows") return;
      const current = await getVersion();
      const history = versionHistory();
      if (history[0]?.version !== current) {
        history.unshift({ version: current, seen: Date.now() });
        localStorage.setItem("update.history", JSON.stringify(history.slice(0, 10)));
      }
      setVersion(current);
    });
  }, []);

  function change(auto: boolean, preview: boolean) {
    localStorage.setItem("update.auto", auto ? "on" : "off");
    localStorage.setItem("update.channel", preview ? "beta" : "stable");
    channel.current = preview;
    setAutomatic(auto);
    setBeta(preview);
    setOffer(null);
    setLast(Number(localStorage.getItem(stamp(preview))) || 0);
  }

  const check = useCallback(async (manual: boolean) => {
    if (!version || installing) return;
    if (manual) show(true);
    if (checking.current) return;
    checking.current = true;
    setOffer(null);
    setMessage("Checking for updates…");
    try {
      const next = await invoke<Offer | null>("check_update", {beta});
      if (channel.current !== beta) return;
      const now = Date.now();
      localStorage.setItem(stamp(beta), String(now));
      setLast(now);
      setOffer(next);
      setMessage(next ? "" : "Vault is up to date.");
      if (next) show(true);
    } catch (e) { setMessage(String(e)); }
    finally { checking.current = false; }
  }, [version, beta, installing]);

  useEffect(() => {
    if (!version) return;
    const listeners = [
      listen("check-updates", () => void check(true)),
      listen<[number, number | null]>("update-progress", ({payload}) =>
        setMessage("Downloading " + progressText(payload[0], payload[1] ?? undefined))),
      listen("update-installing", () => setMessage("Verifying backup and restarting Vault…")),
    ];
    return () => listeners.forEach(p => { void p.then(off => off()); });
  }, [check, version]);

  useEffect(() => {
    if (!automatic || !version || visible || mode !== "ready") return;
    const run = () => {
      const now = Date.now();
      const attempt = "update.attempt." + beta;
      if (!updateDue(last, now) || !updateDue(Number(localStorage.getItem(attempt)), now)) return;
      localStorage.setItem(attempt, String(now));
      void check(false);
    };
    const start = window.setTimeout(run, 30000);
    const tick = window.setInterval(run, 900000);
    return () => { clearTimeout(start); clearInterval(tick); };
  }, [automatic, version, visible, mode, last, beta, check]);

  useEffect(() => {
    if (visible) dialog.current?.showModal();
    else dialog.current?.close();
  }, [visible]);

  async function install() {
    if (!offer || mode !== "ready" || installing) return;
    setInstalling(true);
    setMessage("Preparing download…");
    try { await invoke("install_update", {beta, version: offer.version}); }
    catch (e) { setMessage(String(e)); setInstalling(false); }
  }

  return <ModeContext.Provider value={setMode}>
    <ControlsContext.Provider value={version ? {version, last, automatic, beta, change, check} : null}>
      <SettingsBusy.Provider value={setSettingsBusy}>{children}</SettingsBusy.Provider>
    </ControlsContext.Provider>
    <dialog ref={dialog} className="panel discard-dialog" style={{width:420}}
      aria-label="Vault updates" onKeyDown={e => e.stopPropagation()}
      onCancel={e => { e.preventDefault(); if (!installing) show(false); }}>
      <strong>Vault {version}{offer && " → " + offer.version} · {beta ? "Beta" : "Stable"}</strong>
      {offer && <>
        <p style={{whiteSpace:"pre-wrap", overflowWrap:"anywhere", maxHeight:"30vh", overflowY:"auto"}}>{offer.notes || "A new version is available."}</p>
        <p>{mode === "locked" && !installing ? "Unlock Vault and check again to install." :
          mode === "busy" && !installing ? "Finish editing or close other dialogs before installing." :
          "Vault will verify the download, back up the active vault, lock and restart."}</p>
      </>}
      <p role="status">{message}</p>
      <button disabled={installing} className="btn-ghost" onClick={() => show(false)}>{offer ? "Remind me later" : "Close"}</button>
      {offer && <button className="btn-primary" disabled={installing || mode !== "ready"} onClick={install}>Update now</button>}
    </dialog>
  </ModeContext.Provider>;
}

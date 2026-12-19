import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { syncStatus, webdavStatus, syncWebdavNow } from "../api";
import { describeSync } from "../utils/sync";

export default function SyncIndicator({ settingsOpen }: { settingsOpen: boolean }) {
  const [status, setStatus] = useState<ReturnType<typeof describeSync>>(null);
  const [retrying, setRetrying] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let version = 0;
    let check: boolean | undefined;
    let lastCheck: number | undefined;
    const refresh = async () => {
      const request = ++version;
      try {
        const [folder, dav] = await Promise.all([syncStatus(), webdavStatus()]);
        if (request === version) {
          setStatus(describeSync(folder, dav, check, lastCheck));
          setFailed(false);
        }
      } catch {
        if (request === version) setFailed(true);
      }
    };
    const listeners = [
      listen("webdav-status", refresh),
      listen<boolean>("folder-check", event => {
        check = event.payload;
        if (check) lastCheck = Date.now();
        void refresh();
      }),
    ];
    void refresh();
    return () => {
      version++;
      listeners.forEach(listener => listener.then(remove => remove()));
    };
  }, [settingsOpen]);

  if (!status && !failed) return null;
  return (
    <div className="vault-notice" role="status">
      {failed ? "Could not read sync status." : status?.label}
      {status?.retry && (
        <button disabled={retrying} className="btn-ghost" onClick={async () => {
          setRetrying(true);
          try { await syncWebdavNow(); }
          catch { setFailed(true); }
          finally { setRetrying(false); }
        }}>{retrying ? "Syncing..." : "Retry"}</button>
      )}
    </div>
  );
}

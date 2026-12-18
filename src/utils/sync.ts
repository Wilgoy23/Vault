import type { SyncStatus, WebDavStatus } from "../api";

const time = (ms: number) => new Date(ms).toLocaleString(undefined, {
  month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
});

export function describeSync(folder: SyncStatus, dav: WebDavStatus, check?: boolean, lastCheck?: number) {
  if (dav.configured) {
    const last = dav.last_sync ? time(dav.last_sync * 1000) : null;
    if (dav.error) return { label: "WebDAV sync failed" + (last ? " \u00b7 Last sync " + last : ""), retry: true };
    return { label: last ? "WebDAV synced " + last : "Waiting for WebDAV sync...", retry: false };
  }
  if (!folder.folder) return null;
  const label = folder.missing ? "Sync folder unavailable \u00b7 Retrying automatically"
    : check === false ? "Folder check failed \u00b7 Retrying automatically"
    : lastCheck ? "Sync folder checked " + time(lastCheck) : "Checking sync folder...";
  return { label, retry: false };
}

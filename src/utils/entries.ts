import type { Entry, Folder } from "../types";

export function searchEntries(entries: Entry[], folders: Folder[], query: string, active: string | null = null) {
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const names = new Map(folders.map(f => [f.id, f.name]));
  return entries.filter(e => {
    if (active !== null && e.folder_id !== active) return false;
    if (!terms.length) return true;
    const fields = [e.name, e.email, e.username, e.url, names.get(e.folder_id ?? "")]
      .map(value => value?.toLowerCase() ?? "");
    return terms.every(term => fields.some(field => field.includes(term)));
  });
}

const editable = ["name", "username", "email", "password", "url", "notes", "folder_id", "totp_secret"] as const;
export function hasChanges(form: Partial<Entry>, initial: Partial<Entry>) {
  return editable.some(key => (form[key] ?? "") !== (initial[key] ?? ""));
}

export type Collection = "all" | "favorites" | "recent";

export function collectEntries(entries: Entry[], collection: Collection) {
  if (collection === "favorites") return entries.filter(entry => entry.favorite);
  if (collection === "recent") return entries.filter(entry => entry.last_used_at)
    .sort((a, b) => (b.last_used_at ?? 0) - (a.last_used_at ?? 0));
  return entries;
}

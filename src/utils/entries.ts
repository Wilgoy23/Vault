import type { Entry, Folder } from "../types";

export function searchEntries(entries: Entry[], folders: Folder[], query: string, active: string | null = null) {
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const names = new Map(folders.map(f => [f.id, f.name]));
  const matches = entries.filter(e => {
    if (active !== null && e.folder_id !== active) return false;
    if (!terms.length) return true;
    const fields = [e.name, e.email, e.username, e.url, e.category || 'Login', e.tags, names.get(e.folder_id ?? "")]
      .map(value => value?.toLowerCase() ?? "");
    return terms.every(term => {
      if (term.startsWith("#")) return tagsOf(e).includes(term.slice(1));
      if (term.startsWith("type:")) return (e.category || "Login").toLowerCase().replace(/\s+/g, "-") === term.slice(5);
      if (term.startsWith("site:")) {
        const host = term.slice(5);
        if (!host || e.category) return false;
        return e.url?.trim() ? hostname(e.url) === host : matchesSiteName(e.name, host);
      }
      return fields.some(field => field.includes(term));
    });
  });
  if (terms.some(t => t.startsWith("site:"))) {
    matches.sort((a, b) => Number(!!b.url?.trim()) - Number(!!a.url?.trim()));
  }
  return matches;
}

// Name suggestions are a convenience, never proof of site identity.
function matchesSiteName(name: string, host: string) {
  if (!/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(host)) return false;
  const parts = host.split(".");
  const suffix = parts.pop()!;
  if (suffix.length === 2 && /^(co|com|net|org|gov|ac|edu)$/.test(parts[parts.length - 1])) parts.pop();
  const brand = parts.pop();
  if (!brand || brand.length < 3 || brand.startsWith("xn--") || !/[a-z]/.test(brand)) return false;
  return name.toLowerCase().split(/[^\p{L}\p{N}]+/u).includes(brand) || name.toLowerCase() === brand;
}

const editable = ["category", "tags", "name", "username", "email", "password", "url", "notes", "folder_id", "totp_secret"] as const;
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

export function tagsOf(entry: Entry) {
  return (entry.tags || "").toLowerCase().split(/[,\s]+/).map(t => t.replace(/^#/, "")).filter(Boolean);
}

function hostname(url?: string) {
  if (!url) return "";
  try {
    const parsed = new URL(url.includes("://") ? url : "https://" + url);
    return ["http:", "https:"].includes(parsed.protocol) ? parsed.hostname : "";
  } catch { return ""; }
}

export function secretLabel(category?: string) {
  if (!category || category === "Wi-Fi") return "Password";
  return category === "Software license" ? "License key" : "Content";
}

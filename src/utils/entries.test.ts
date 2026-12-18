import { describe, expect, it } from "vitest";
import type { Entry } from "../types";
import { collectEntries, hasChanges, searchEntries } from "./entries";

const entry: Entry = {
  id: "1", name: "Store", email: "alex@example.org", username: "Bird",
  url: "https://shop.example.com", folder_id: "a", password: "hidden",
  notes: "private", totp_secret: "seed", created_at: 1, updated_at: 1,
};
const entries = [entry, { ...entry, id: "2", folder_id: undefined, username: undefined }];
const folders = [{ id: "a", name: "Work" }];

describe("entry search", () => {
  it.each(["bird", "WORK", "  Sto   biRD ", "work alex shop.example", "work example.org"])(
    "matches %s", query => expect(searchEntries(entries, folders, query)).toEqual([entry])
  );
  it.each(["hidden", "private", "seed", "work missing"])("excludes %s", query => {
    expect(searchEntries(entries, folders, query)).toEqual([]);
  });
  it("preserves folder scope and ordering", () => {
    expect(searchEntries(entries, folders, "  ")).toEqual(entries);
    expect(searchEntries(entries, folders, "store", "a")).toEqual([entry]);
    expect(searchEntries(entries, folders, "bird", "b")).toEqual([]);
  });
});

describe("draft changes", () => {
  it("treats blank optional values and default folders as unchanged", () => {
    expect(hasChanges({ username: "", folder_id: "a" }, { folder_id: "a" })).toBe(false);
  });
  it.each(["name", "username", "email", "password", "url", "notes", "folder_id", "totp_secret"])(
    "detects edits to %s", key => expect(hasChanges({ ...entry, [key]: "" }, entry)).toBe(true)
  );
  it("ignores usage updates", () => {
    expect(hasChanges({ ...entry, use_count: 2 }, entry)).toBe(false);
  });
});

describe("entry collections", () => {
  const first = { ...entry, favorite: true, last_used_at: 10 };
  const second = { ...entry, id: "2", last_used_at: 20 };
  const unused = { ...entry, id: "3", favorite: true };
  const all = [first, second, unused];
  it("shows starred entries even before first use", () => {
    expect(collectEntries(all, "favorites")).toEqual([first, unused]);
  });
  it("sorts recent copies without changing vault order", () => {
    expect(collectEntries(all, "recent")).toEqual([second, first]);
    expect(collectEntries(all, "all")).toEqual([first, second, unused]);
  });
  it("respects search scope inside a collection", () => {
    expect(collectEntries(searchEntries(all, folders, "missing"), "favorites")).toEqual([]);
  });
});

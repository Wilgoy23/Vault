import { expect, it } from "vitest";
import { describeSync } from "./sync";

const folder = { supported: true, folder: "local", missing: false };
const dav = {
  configured: false, url: null, username: null, awaiting_join: false,
  last_sync: null, error: null, password_changed: false,
};

it("hides status for local vaults", () => {
  expect(describeSync({ ...folder, folder: null }, dav)).toBeNull();
});
it("reports a missing folder even after a successful check", () => {
  expect(describeSync({ ...folder, missing: true }, dav, true, 100)?.label).toContain("unavailable");
});
it("distinguishes a local check from remote sync", () => {
  expect(describeSync(folder, dav, true, 100)?.label).toContain("folder checked");
  expect(describeSync(folder, dav, false, 100)?.label).toContain("failed");
});
it("offers WebDAV retry and clears it after recovery", () => {
  const active = { ...dav, configured: true, last_sync: 100 };
  const failure = describeSync(folder, { ...active, error: "unreachable" });
  expect(failure?.retry).toBe(true);
  expect(failure?.label).toContain("Last sync");
  expect(describeSync(folder, active)?.retry).toBe(false);
});

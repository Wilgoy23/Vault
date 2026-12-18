import { describe, expect, it } from "vitest";
import { progressText, updateDue } from "./updates";

describe("update checks", () => {
  const now = 1_800_000_000_000;
  it("checks on first run and recovers from invalid timestamps or clock changes", () => {
    for (const last of [0, NaN, now + 1]) expect(updateDue(last, now)).toBe(true);
  });
  it("waits a full day", () => {
    expect(updateDue(now - 86399999, now)).toBe(false);
    expect(updateDue(now - 86400000, now)).toBe(true);
  });
  it("reports progress with or without a known size", () => {
    expect(progressText(3, 4)).toBe("75%");
    expect(progressText(5, 4)).toBe("100%");
    expect(progressText(1048576)).toBe("1.0 MB");
  });
});

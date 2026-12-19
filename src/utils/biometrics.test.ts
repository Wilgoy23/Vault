import { expect, it } from "vitest";
import { canPrompt, labelFor, shouldPrompt } from "./biometrics";

const face = { kind: 1, expiry: 100 };

it("labels only supported iOS biometric methods", () => {
  expect(labelFor(1)).toBe("Face ID");
  expect(labelFor(2)).toBe("Touch ID");
  expect(canPrompt({kind: 2, expiry: 100}, 99999)).toBe(true);
  expect(canPrompt({kind: 0, expiry: 100}, 99999)).toBe(false);
  expect(canPrompt(null, 0)).toBe(false);
});

it("stops prompting at expiry and preserves manual fallback", () => {
  expect(canPrompt(face, 100000)).toBe(false);
  expect(shouldPrompt(face, 99999, true, true, false, false)).toBe(true);
  expect(shouldPrompt(face, 100000, true, true, false, false)).toBe(false);
  expect(shouldPrompt(face, 99999, false, true, false, false)).toBe(false);
});

it("does not interrupt password entry or retry a cancelled prompt", () => {
  expect(shouldPrompt(face, 99999, true, false, false, false)).toBe(false);
  expect(shouldPrompt(face, 99999, true, true, true, false)).toBe(false);
  expect(shouldPrompt(face, 99999, true, true, false, true)).toBe(false);
});

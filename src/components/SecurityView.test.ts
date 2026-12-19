import { expect, it } from "vitest";
import { runAudit } from "./SecurityView";

it("counts overlapping health findings once per affected login", () => {
  const base = { id: "1", name: "Example", password: "short", email: "", created_at: 1, updated_at: 1 };
  const report = runAudit([base, { ...base, id: "2" },
    { ...base, id: "3", password: "Long!Example12345", password_changed_at: Date.now() / 1000 }]);
  expect(report.issueCount).toBe(6);
  expect(report.affected).toBe(2);
});
it("reports no findings for an empty vault", () => {
  expect(runAudit([]).affected).toBe(0);
});

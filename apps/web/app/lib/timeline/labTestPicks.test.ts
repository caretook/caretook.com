import { describe, expect, it } from "vitest";
import { labTestPicks } from "./labTestPicks";

const first = (query: string, ...rest: [Parameters<typeof labTestPicks>[1]?, "es"?]) =>
  labTestPicks(query, rest[0] ?? [], rest[1] ?? "en")[0];

describe("the tests suggested as a lab is typed", () => {
  it("offers a test by any of its names, saying which was typed where the one shown isn't it", () => {
    expect(first("k")).toEqual({ name: "Potassium", unit: "mmol/L", also: "K" });
    expect(first("sgpt")).toMatchObject({ name: "ALT", also: "SGPT" });
    expect(first("potas")).toEqual({ name: "Potassium", unit: "mmol/L" });
  });

  it("says a Spanish name to an English reader only where no English one is what was typed", () => {
    const mch = (query: string, language: "en" | "es" = "en") =>
      labTestPicks(query, [], language).find(
        ({ name }) => name === (language === "es" ? "Hemoglobina Corpuscular Media" : "MCH"),
      );
    expect(mch("hemoglob")?.also).toBe("Mean Corpuscular Hemoglobin");
    expect(mch("hemoglobina")?.also).toBe("Hemoglobina Corpuscular Media");
    expect(mch("hemoglob", "es")).toBeDefined();
    expect(mch("hemoglob", "es")?.also).toBeUndefined();
  });

  it("offers the group's newest spelling with its last unit, once, before the rest", () => {
    const own = [{ name: "Sodium, Serum" }, { name: "Sodium", unit: "mEq/L" }, { name: "Sodium, Urine" }];
    const picks = labTestPicks("sod", own, "en");
    expect(picks.slice(0, 2)).toEqual([
      { name: "Sodium, Serum", unit: "mEq/L" },
      { name: "Sodium, Urine", unit: "mmol/L" },
    ]);
    expect(picks.map(({ name }) => name)).not.toContain("Sodium");
  });

  it("finds the group's tests the list doesn't hold", () => {
    expect(labTestPicks("zor", [{ name: "Zorbium level", unit: "mg/L" }], "en")).toEqual([
      { name: "Zorbium level", unit: "mg/L" },
    ]);
  });

  it("offers a name in Spanish where the app is, and the group's own spelling still", () => {
    expect(first("sod", [], "es")).toEqual({ name: "Sodio", unit: "mmol/L" });
    expect(first("sod", [{ name: "Sodium" }], "es")).toMatchObject({ name: "Sodium" });
  });

  it("offers nothing for nothing typed, and at most twenty", () => {
    expect(labTestPicks(" ", [{ name: "Sodium" }], "en")).toEqual([]);
    expect(labTestPicks("c", [], "en")).toHaveLength(20);
  });
});

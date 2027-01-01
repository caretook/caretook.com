import { parseSearch } from "@caretook/data/domain";
import { wordsOf } from "@caretook/data/i18n";
import { entryKind } from "@caretook/data/labels/timeline";
import { serverText } from "@caretook/data/i18n/server";
import { describe, expect, test } from "vitest";

import { ACCENTS } from "../../components/ui/accents";
import { conditionChangeRow, entrySummary, KIND_META, removedChangeText, TODO_CHIP } from "./entryDisplay";

describe("KIND_META's colours", () => {
  test("every kind has an accent or neutral, and a look", () => {
    for (const [kind, meta] of Object.entries(KIND_META)) {
      expect([...ACCENTS, "neutral"], kind).toContain(meta.accent);
      expect(["solid", "soft"], kind).toContain(meta.look);
    }
  });

  test("a dose and a medication change share an accent in different looks", () => {
    expect(KIND_META.dose.accent).toBe(KIND_META.medicationChange.accent);
    expect(KIND_META.dose.look).not.toBe(KIND_META.medicationChange.look);
  });

  test("no two kinds share an icon, or an accent in one look", () => {
    const metas = Object.values(KIND_META);
    expect(new Set(metas.map((meta) => meta.Icon)).size).toBe(metas.length);
    expect(new Set(metas.map((meta) => `${meta.accent} ${meta.look}`)).size).toBe(metas.length);
  });

  test("a note is neutral and quick entry's to-do is soft orange", () => {
    expect(KIND_META.note.accent).toBe("neutral");
    expect(TODO_CHIP).toEqual({ accent: "orange", look: "soft" });
  });
});

describe("removed names", () => {
  const C = "11111111-2222-4333-8444-555555555555";

  test("a change whose summary is gone reads as its removed name, changed", () => {
    expect(removedChangeText("Removed medication")).toBe("Removed medication changed");
  });

  test("a live condition's change keeps its heading and lines", () => {
    const row = conditionChangeRow({
      conditionId: C,
      change: "resolved",
      conditionName: "Type 2 diabetes",
    } as never);
    expect(row.heading).toContain("Type 2 diabetes");
    expect(row.removed).toBeUndefined();
  });

  test("a deleted condition's scrubbed change reads Removed condition changed, with no lines", () => {
    const scrubbed = { conditionId: C, change: "added", conditionName: "" } as never;
    expect(conditionChangeRow(scrubbed)).toEqual({
      heading: "Removed condition changed",
      lines: [],
      removed: true,
    });
    // A scrub that drops the name altogether reads the same.
    expect(conditionChangeRow({ conditionId: C, change: "edited" } as never).heading).toBe(
      "Removed condition changed",
    );
  });
});

describe("a lab report's row", () => {
  const units = {} as never;
  const report = (results: object[] | null) =>
    ({ kind: "labResults", details: results && { results }, title: null, body: null }) as never;
  const named = (...names: string[]) => names.map((name, i) => ({ name, value: i + 1 }));

  test("shows flagged values first, four in all, and counts the rest", () => {
    const results: object[] = named("A", "B", "C", "D", "E", "F");
    // Flagged by its range alone, as most are.
    results[4] = { name: "E", value: 5, high: 4 };
    const { readings } = entrySummary(report(results), units);
    expect(readings.map((line) => line.split(" ")[0])).toEqual(["E", "A", "B", "C", "+2"]);
  });

  test("a searched test comes first, before the flagged ones", () => {
    const results: object[] = named("Aro", "Bel", "Cim", "Dov", "Eck", "Fenwick");
    results[3] = { name: "Dov", value: 5, high: 4 };
    const first = (q: string) =>
      entrySummary(report(results), units, undefined, parseSearch(q)).readings.map((l) => l.split(" ")[0]);
    expect(first("fenw")).toEqual(["Fenwick", "Dov", "Aro", "Bel", "+2"]);
    // Matched in the entry's text only.
    expect(first("clinic")).toEqual(["Dov", "Aro", "Bel", "Cim", "+2"]);
  });

  test("four values need no more line, and none give no lines", () => {
    expect(entrySummary(report(named("A", "B", "C", "D")), units).readings).toHaveLength(4);
    expect(entrySummary(report(null), units).readings).toEqual([]);
  });

  test("Spanish writes its own decimals and flag words", () => {
    // A device whose Spanish writes a decimal comma; the default locale writes a point.
    const words = wordsOf(serverText("es", { throwOnMissing: true }), "es", "es-ES");
    const results = [{ name: "Potasio", value: 4.1, low: 5 }];
    expect(entrySummary(report(results), units, words).readings).toEqual(["Potasio 4,1, Bajo"]);
  });
});

describe("a paper's row", () => {
  const units = {} as never;
  const paper = (title: string | null, summary: string | null) =>
    ({ kind: "paperwork", title, details: summary && { summary }, body: null }) as never;

  test("is headed by its title, else by its kind, and shows its summary apart from its text", () => {
    const summary = "Home after two nights.\nStart the water pill tomorrow.";
    expect(entrySummary(paper("Discharge papers", summary), units)).toMatchObject({
      heading: "Discharge papers",
      summary,
    });
    // An untitled paper still says what it is; another kind's row has no such line.
    expect(entrySummary(paper(null, null), units)).toMatchObject({
      heading: entryKind.paperwork,
      summary: null,
    });
    const note = { kind: "note", title: null, details: { summary }, body: null } as never;
    expect(entrySummary(note, units)).toMatchObject({ heading: null, summary: null });
  });
});

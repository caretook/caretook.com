import type { AllergySeverity, DuePass } from "@caretook/data/schema";
import type { ResultSection } from "../search/searchResults";
import type { StripState } from "./medicationStrip";

import { clockText } from "@caretook/data/domain";
import { createText, ENGLISH, wordsOf } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";
import { SEARCH_ITEM_TYPES } from "@caretook/data/schema";
import { describe, expect, it } from "vitest";
import { endLabels, monthlyLabels, monthlyOptions, unitText, visitLabel } from "../appointments/repeatChoice";
import { countText, resultCountText } from "../search/searchResults";
import { allergyWarning } from "./allergies";
import { medCountText, medicationStripText } from "./medicationStrip";

const SPANISH = wordsOf(serverText("es", { throwOnMissing: true }), "es");
/** "08:00" as Spanish words write it. */
const ES_EIGHT = clockText("08:00", SPANISH);

/** English (the same with and without words) and Spanish. */
const both = <T>(write: (words?: typeof ENGLISH) => T): [T, T] => {
  expect(write(ENGLISH)).toEqual(write());
  return [write(), write(SPANISH)];
};
/** `Intl` puts narrow no-break spaces in: not what's tested. */
const plain = (texts: string[]) => texts.map((text) => text.replace(/\s/g, " "));

describe("the allergy warning, in English and Spanish", () => {
  const allergy = (substance: string, severity: AllergySeverity = "unknown") => ({
    id: substance,
    substance,
    reaction: null,
    severity,
  });
  const warning = (...matches: ReturnType<typeof allergy>[]) => both((w) => allergyWarning(matches, w));

  it("names none, one, two and many", () => {
    expect(warning()).toEqual([null, null]);
    expect(warning(allergy("Sulfa"))).toEqual([
      "Matches an allergy on file: Sulfa",
      "Coincide con una alergia registrada: Sulfa",
    ]);
    expect(warning(allergy("Penicillin", "severe"), allergy("Sulfa"))).toEqual([
      "Matches allergies on file: Penicillin (severe), Sulfa",
      "Coincide con alergias registradas: Penicillin (grave), Sulfa",
    ]);
    expect(warning(allergy("A", "severe"), allergy("B", "moderate"), allergy("C", "mild"))).toEqual([
      "Matches allergies on file: A (severe), B (moderate), C (mild)",
      "Coincide con alergias registradas: A (grave), B (moderada), C (leve)",
    ]);
  });

  it("shows what people wrote as it is", () => {
    for (const text of ["{{list}}", "$t(search.none)", "$& <b>"])
      expect(warning(allergy(text, "mild"))).toEqual([
        `Matches an allergy on file: ${text} (mild)`,
        `Coincide con una alergia registrada: ${text} (leve)`,
      ]);
  });
});

describe("search counts, in English and Spanish", () => {
  const section = (type: ResultSection["type"], total: number): ResultSection => ({
    type,
    hits: [],
    total,
    hidden: 0,
    full: false,
  });

  it("counts every kind: none, one, two and many", () => {
    const counts = Object.fromEntries(
      SEARCH_ITEM_TYPES.map((type) => [
        type,
        [0, 1, 2, 1_000_000].map((n) => both((w) => countText(type, n, w))),
      ]),
    );
    const forms = (one: string, other: string, esOne: string, esOther: string) => [
      [`0 ${other}`, `0 ${esOther}`],
      [`1 ${one}`, `1 ${esOne}`],
      [`2 ${other}`, `2 ${esOther}`],
      [`1000000 ${other}`, `1000000 de ${esOther}`],
    ];
    expect(counts).toEqual({
      provider: forms("provider", "providers", "profesional de salud", "profesionales de salud"),
      medication: forms("medication", "medications", "medicamento", "medicamentos"),
      todo: forms("todo", "todos", "tarea", "tareas"),
      entry: forms("entry", "entries", "registro", "registros"),
      condition: forms("condition", "conditions", "afección", "afecciones"),
    });
  });

  it("counts in English's own forms where the language's labels aren't loaded", () => {
    const unloaded = wordsOf(createText({ language: "es", english: [], throwOnMissing: true }), "es");
    expect(countText("entry", 1, unloaded)).toBe("1 entry");
    expect(countText("entry", 1_000_000, unloaded)).toBe("1000000 entries");
  });

  it("lists one, two and many kinds", () => {
    const result = (...sections: ResultSection[]) => both((w) => resultCountText(sections, "x", null, w));
    const [meds, entries, todo] = [section("medication", 2), section("entry", 14), section("todo", 1)];
    expect(result(entries)).toEqual(["14 entries", "14 registros"]);
    expect(result(meds, entries)).toEqual(["2 medications and 14 entries", "2 medicamentos y 14 registros"]);
    expect(result(meds, todo, entries)).toEqual([
      "2 medications, 1 todo and 14 entries",
      "2 medicamentos, 1 tarea y 14 registros",
    ]);
  });

  it("says there are none, with a text, a tag or both", () => {
    const none = (q: string, tag?: string) => both((w) => resultCountText([], q, tag, w));
    expect(none(" knee ")).toEqual(["No matches for “knee”", "No hay resultados para “knee”"]);
    expect(none("")).toEqual(["No matches for “”", "No hay resultados para “”"]);
    expect(none("knee", "Urgent")).toEqual([
      "No matches for “knee” tagged “Urgent”",
      "No hay resultados para “knee” con la etiqueta “Urgent”",
    ]);
    expect(none(" ", "Urgent")).toEqual(["Nothing is tagged “Urgent”", "Nada tiene la etiqueta “Urgent”"]);
    expect(none("{{tag}} $t(x)", "$&")).toEqual([
      "No matches for “{{tag}} $t(x)” tagged “$&”",
      "No hay resultados para “{{tag}} $t(x)” con la etiqueta “$&”",
    ]);
  });
});

describe("the medication strip, in English and Spanish", () => {
  const slots = (n: number) =>
    Array.from({ length: n }, () => ({ medication: { name: "Fictional Interval" } }));
  const strip = (
    over: Partial<{
      state: StripState;
      name: string | null;
      open: number;
      of: number;
      tomorrow: boolean;
      more: number;
    }>,
  ) => {
    const { state = "next", name = "Night", open = 4, of = open, tomorrow = false, more = 0 } = over;
    const pass = { name, time: "08:00", open: slots(open), slots: slots(of), partly: open < of };
    return both(
      (w) => medicationStripText({ state, pass: pass as unknown as DuePass, tomorrow, more }, w).text,
    );
  };

  it("counts none, one, two and many", () => {
    expect([0, 1, 2, 4].map((n) => both((w) => medCountText(n, w)))).toEqual([
      ["0 meds", "0 medicamentos"],
      ["1 med", "1 medicamento"],
      ["2 meds", "2 medicamentos"],
      ["4 meds", "4 medicamentos"],
    ]);
    expect(medCountText(1_000_000, SPANISH)).toBe("1000000 de medicamentos");
  });

  it("says the pass, what's left of it and the others due", () => {
    expect(strip({})).toEqual([
      "Next: Night · 8:00 · 4 meds",
      `Próxima: Night · ${ES_EIGHT} · 4 medicamentos`,
    ]);
    expect(strip({ state: "due", open: 1, of: 3 })).toEqual([
      "Due: Night · 8:00 · 1 med left",
      `Pendiente: Night · ${ES_EIGHT} · queda 1 medicamento`,
    ]);
    expect(strip({ state: "overdue", open: 2, of: 3, more: 1 })).toEqual([
      "Overdue: Night · 8:00 · 2 meds left · +1 more",
      `Atrasada: Night · ${ES_EIGHT} · quedan 2 medicamentos · +1 más`,
    ]);
  });

  it("says tomorrow's, and a medication's own time without a count", () => {
    expect(strip({ tomorrow: true, open: 0, of: 2 })).toEqual([
      "Next: Night · tomorrow 8:00 · 2 meds",
      `Próxima: Night · mañana, ${ES_EIGHT} · 2 medicamentos`,
    ]);
    expect(strip({ name: null, tomorrow: true })).toEqual([
      "Next: Fictional Interval · tomorrow 8:00",
      `Próxima: Fictional Interval · mañana, ${ES_EIGHT}`,
    ]);
  });

  it("gives the parts too", () => {
    const pass = { name: "Night", time: "08:00", open: slots(1), slots: slots(1), partly: false };
    expect(
      medicationStripText(
        { state: "due", pass: pass as unknown as DuePass, tomorrow: false, more: 0 },
        SPANISH,
      ),
    ).toMatchObject({ lead: "Pendiente", title: "Night", rest: `${ES_EIGHT} · 1 medicamento` });
  });
});

describe("the repeat field, in English and Spanish", () => {
  it("names Custom's unit: none, one, two and many", () => {
    const units = (n: number) =>
      (["daily", "weekly", "monthly"] as const).map((unit) => both((w) => unitText(unit, n, w)));
    const many = [
      ["days", "días"],
      ["weeks", "semanas"],
      ["months", "meses"],
    ];
    expect(units(0)).toEqual(many);
    expect(units(1)).toEqual([
      ["day", "día"],
      ["week", "semana"],
      ["month", "mes"],
    ]);
    expect(units(2)).toEqual(many);
    expect(units(99)).toEqual(many);
    // An emptied number box.
    expect(units(NaN)).toEqual(many);
  });

  it("names the end's choices for visits and times", () => {
    expect(both((w) => endLabels("visits", w))).toEqual([
      { after: "After a number of visits", count: "Number of visits" },
      { after: "Después de un número de visitas", count: "Número de visitas" },
    ]);
    expect(both((w) => endLabels("times", w))).toEqual([
      { after: "After a number of times", count: "Number of times" },
      { after: "Después de un número de veces", count: "Número de veces" },
    ]);
  });

  it("names the monthly choices", () => {
    const options = (day: string) =>
      both((w) => monthlyOptions(day, { monthlyBy: "date" }, w).map((o) => o.label));
    expect(options("2026-11-18")).toEqual([
      ["On the 18th", "On the 3rd Wednesday"],
      ["El día 18", "El tercer miércoles"],
    ]);
    expect(options("2027-03-31")).toEqual([
      ["On the 31st (skips shorter months)", "On the last Wednesday", "On the last day"],
      ["El día 31 (omite los meses más cortos)", "El último miércoles", "El último día"],
    ]);
    const weeks = ([1, 2, 4, 5] as const).map((nth) =>
      both((w) => monthlyLabels("2026-11-18", { nth, weekday: "SU" }, w).weekday),
    );
    expect(weeks).toEqual([
      ["On the 1st Sunday", "El primer domingo"],
      ["On the 2nd Sunday", "El segundo domingo"],
      ["On the 4th Sunday", "El cuarto domingo"],
      ["On the 5th Sunday", "El quinto domingo"],
    ]);
  });

  it("writes a preview line, all day and timed in the viewer's zone", () => {
    const visit = { day: "2026-11-18", start: "2026-11-19T06:00:00Z" };
    expect(plain(both((w) => visitLabel(visit, true, w)))).toEqual(["Wed, Nov 18", "mié, 18 nov"]);
    expect(plain(both((w) => visitLabel(visit, false, w)))).toEqual([
      "Wed, Nov 18, 10:00 PM",
      "mié, 18 nov, 10:00 p.m.",
    ]);
  });
});

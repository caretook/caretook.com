import type { NutritionDetails, UnitChoices } from "@caretook/data/schema";

import { DEFAULT_UNITS, timelineEntryContentZSchema } from "@caretook/data/schema";
import { describe, expect, it } from "vitest";
import { invalid } from "../../../../lib/core/api";
import {
  amountInputValue,
  entryContentFromForm,
  entryUpdateFromForm,
  parseUnits,
  storedAmountName,
  vitalInputName,
} from "./entryFormData";
import { amountIssue, issueFor } from "./formIssues";

const METRIC = { temperature: "c", weight: "kg", glucose: "mg/dL", volume: "mL", energy: "kcal" } as const;
const WHEN = "2026-11-17T10:00:00-08:00[America/Los_Angeles]";
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  return f;
};

describe("parseUnits", () => {
  it("reads the units the form showed", () => {
    expect(parseUnits(JSON.stringify(METRIC))).toEqual(METRIC);
  });

  it("falls back to the defaults on anything else", () => {
    expect(parseUnits("")).toEqual(DEFAULT_UNITS);
    expect(parseUnits("{not json")).toEqual(DEFAULT_UNITS);
    expect(parseUnits(JSON.stringify({ temperature: "k" }))).toEqual(DEFAULT_UNITS);
  });
});

describe("vitalInputName", () => {
  it("names a reading's input by index and key", () => {
    expect(vitalInputName(0, "type")).toBe("vital.0.type");
    expect(vitalInputName(2, "systolic")).toBe("vital.2.systolic");
  });
});

describe("entryContentFromForm", () => {
  it("shapes a symptom, with the time as UTC and blanks as null", () => {
    const content = entryContentFromForm(
      form({ kind: "symptom", symptomName: "Knee pain", severity: "4", body: "  ", occurredAt: WHEN }),
      DEFAULT_UNITS,
    );
    expect(content).toMatchObject({
      kind: "symptom",
      occurredAt: "2026-11-17T18:00:00.000Z",
      title: null,
      body: null,
      details: { name: "Knee pain", severity: 4 },
    });
    expect(typeof content.timeZone).toBe("string");
  });

  it("leaves an unrated severity null, and a malformed time empty", () => {
    const content = entryContentFromForm(
      form({ kind: "symptom", symptomName: "x", severity: "", occurredAt: "yesterday" }),
      DEFAULT_UNITS,
    );
    expect(content.details).toEqual({ name: "x", severity: null });
    expect(content.occurredAt).toBe("");
  });

  it("names a symptom from the feelings scale by its default when nothing is typed", () => {
    const fields = { kind: "symptom", severity: "3", symptomNameDefault: "Feeling", occurredAt: WHEN };
    expect(entryContentFromForm(form({ ...fields, symptomName: " " }), DEFAULT_UNITS).details).toEqual({
      name: "Feeling",
      severity: 3,
    });
    expect(entryContentFromForm(form({ ...fields, symptomName: "Dizzy" }), DEFAULT_UNITS).details).toEqual({
      name: "Dizzy",
      severity: 3,
    });
  });

  it("converts vitals back to stored units, in the order typed", () => {
    const content = entryContentFromForm(
      form({
        kind: "vital",
        occurredAt: WHEN,
        [vitalInputName(0, "type")]: "temperature",
        [vitalInputName(0, "value")]: "98.6",
        [vitalInputName(1, "type")]: "bloodPressure",
        [vitalInputName(1, "systolic")]: "128",
        [vitalInputName(1, "diastolic")]: "82",
      }),
      DEFAULT_UNITS,
    );
    expect(content.kind).toBe("vital");
    const readings = (content.details as { readings: Record<string, unknown>[] }).readings;
    expect(readings[0]!.type).toBe("temperature");
    expect(readings[0]!.value).toBeCloseTo(37, 5);
    expect(readings[1]).toEqual({ type: "bloodPressure", systolic: 128, diastolic: 82 });
  });

  it("keeps metric values as typed, makes blanks and junk null, and skips unknown types", () => {
    const content = entryContentFromForm(
      form({
        kind: "vital",
        [vitalInputName(0, "type")]: "weight",
        [vitalInputName(0, "value")]: "61.5",
        [vitalInputName(1, "type")]: "mood",
        [vitalInputName(2, "type")]: "urineOutput",
        [vitalInputName(2, "value")]: "",
        [vitalInputName(3, "type")]: "heartRate",
        [vitalInputName(3, "value")]: "fast",
      }),
      METRIC,
    );
    expect((content.details as { readings: unknown[] }).readings).toEqual([
      { type: "weight", value: 61.5 },
      { type: "urineOutput", value: null },
      { type: "heartRate", value: null },
    ]);
  });
});

describe("a nutrition entry", () => {
  const IMPERIAL: UnitChoices = { ...METRIC, volume: "fl oz", energy: "kJ" };
  const nutrition = (fields: Record<string, string>, units: UnitChoices = IMPERIAL) =>
    entryContentFromForm(form({ kind: "nutrition", occurredAt: WHEN, ...fields }), units);
  /** The fields a save refuses, as the form gets them. */
  const issuesOf = (content: unknown) => {
    const parsed = timelineEntryContentZSchema.safeParse(content);
    return parsed.success ? [] : invalid("", parsed.error).issues;
  };

  it("builds a food's portion, with typed kJ stored as kcal and blank energy as none", () => {
    const content = nutrition({ item: "food", title: " Lunch ", portion: "half", energy: "2092" });
    expect(content).toMatchObject({ kind: "nutrition", title: "Lunch" });
    expect(content.details).toMatchObject({ item: "food", portion: "half" });
    expect((content.details as { energy: number }).energy).toBeCloseTo(500, 5);
    expect(issuesOf(content)).toEqual([]);

    const plain = nutrition({ item: "food", title: "", portion: "all", energy: "" });
    expect(plain.title).toBeNull();
    expect(plain.details).toEqual({ item: "food", portion: "all", energy: null });
    expect(issuesOf(plain)).toEqual([]);
  });

  it("builds a drink's amount, typed in fl oz, stored in mL", () => {
    const content = nutrition({ item: "drink", title: "Water", volume: "8" });
    expect(content.details).toMatchObject({ item: "drink" });
    expect((content.details as { volume: number }).volume).toBeCloseTo(236.588, 3);
    expect(issuesOf(content)).toEqual([]);
  });

  it("refuses a food with no portion and a drink with no amount, on their own fields", () => {
    const food = issuesOf(nutrition({ item: "food", energy: "100" }));
    expect(food.map((i) => i.path)).toEqual(["details.portion"]);
    expect(issueFor(food, "details.portion")).toBeDefined();
    expect(issueFor(food, "details.portion")).not.toBe(food[0]!.message);

    const drink = issuesOf(nutrition({ item: "drink", volume: "" }));
    expect(drink.map((i) => i.path)).toEqual(["details.volume"]);
    // The range is said in the unit the form showed: 5000 mL is about 169 fl oz.
    expect(amountIssue(drink, "volume", IMPERIAL)).toContain("169");
    expect(amountIssue(drink, "energy", IMPERIAL)).toBeUndefined();
  });

  it.each<[string, NutritionDetails]>([
    ["a food", { item: "food", portion: "threeQuarters", energy: 610 }],
    ["a drink", { item: "drink", volume: 240 }],
    ["a drink with calories", { item: "drink", volume: 240, energy: 150.5 }],
    [
      "a drink with a label's totals",
      { item: "drink", volume: 240, nutrients: { sodium: 0, protein: 8 }, serving: "1 cup", servings: 1.5 },
    ],
  ])("round-trips %s through an edit shown in the user's units", (_, stored) => {
    // What the form shows for the stored details, posted back as it was.
    const fields: Record<string, string> = { item: stored.item, title: "Snack" };
    fields.energy = amountInputValue("energy", stored.energy, IMPERIAL);
    if (stored.energy != null) fields[storedAmountName("energy")] = String(stored.energy);
    fields.nutrients = stored.nutrients ? JSON.stringify(stored.nutrients) : "";
    fields.serving = stored.serving ?? "";
    fields.servings = String(stored.servings ?? "");
    if (stored.item === "food") {
      fields.portion = stored.portion;
    } else {
      fields.volume = amountInputValue("volume", stored.volume, IMPERIAL);
      fields[storedAmountName("volume")] = String(stored.volume);
    }
    const update = entryUpdateFromForm(form({ kind: "nutrition", occurredAt: WHEN, ...fields }), IMPERIAL);
    expect(update.details).toEqual(stored);
    // One key more, even an empty one, would be a change.
    expect(Object.keys(update.details!).sort()).toEqual(Object.keys(stored).sort());
    expect(update.title).toBe("Snack");
  });

  it("takes a changed amount as typed, not the stored one", () => {
    const content = nutrition({ item: "drink", volume: "10", [storedAmountName("volume")]: "240" });
    expect((content.details as { volume: number }).volume).toBeCloseTo(295.735, 3);
  });
});

describe("entryUpdateFromForm", () => {
  it("is the content without the kind", () => {
    const update = entryUpdateFromForm(form({ kind: "symptom", symptomName: "x" }), DEFAULT_UNITS);
    expect(update).not.toHaveProperty("kind");
    expect(update.details).toEqual({ name: "x", severity: null });
  });
});

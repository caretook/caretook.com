import { describe, expect, it } from "vitest";
import { GROUP_ROLE_NAMES, GROUP_ROLES } from "../constants/roles";
import * as schema from "../db/schema";
import { REPEAT_FREQS } from "../domain/appointments/repeatRule";
import { REMINDER_LEADS } from "../domain/calendars/reminderPlan";
import { MEDICATION_TYPES } from "../domain/medications/medicationTypeDisplay";
import { SHARED_FIELDS } from "../domain/profiles/profileVisibility";
import { KIND_LABELS } from "../db/schema/assistant/quickEntry";
import { CONDITION_CHANGES, CONDITION_TRACKED_FIELDS } from "../db/schema/profiles/conditionChange";
import { VITAL_TYPES, VITALS } from "../db/schema/timeline/vitals";
import { labels } from "./en/labels";
import { filterAny, filterName, todoView, todoWho } from "./en/labels/filters";
import { medicationForm } from "./en/labels/medications";
import es from "./es/labels";
import { createText } from "./create";
import { labelWords } from "./labelWords";
import { serverText } from "./server";
import { wordsOf } from "./words";

const vitalFields = VITAL_TYPES.flatMap((type) => VITALS[type].fields.map(({ key }) => `${type}_${key}`));
const plural = (values: readonly string[], forms: readonly string[]) =>
  values.flatMap((value) => forms.map((form) => `${value}_${form}`));

// Each map, with the enum that decides its keys: a new value with no label fails here.
const MAPS: Record<Exclude<keyof typeof labels.text, "searchCount" | "repeatUnit">, readonly string[]> = {
  role: GROUP_ROLE_NAMES,
  roleDescription: GROUP_ROLE_NAMES,
  roleGroup: [...new Set(GROUP_ROLES.map((r) => r.group))],
  medicationType: MEDICATION_TYPES,
  medicationTypeBadge: MEDICATION_TYPES,
  medicationTypeGroup: MEDICATION_TYPES,
  medicationForm: schema.MEDICATION_FORMS,
  medicationStatus: schema.MEDICATION_STATUSES,
  stopReason: schema.MEDICATION_STOP_REASONS,
  medicationField: schema.MEDICATION_TRACKED_FIELDS,
  doseStatus: schema.DOSE_STATUSES,
  vital: VITAL_TYPES,
  vitalShort: VITAL_TYPES,
  vitalField: vitalFields,
  bristol: Object.keys(schema.BRISTOL_TYPES),
  entryKind: schema.TIMELINE_ENTRY_KINDS,
  entryKinds: schema.TIMELINE_ENTRY_KINDS,
  quickEntryKind: Object.keys(KIND_LABELS),
  searchKind: schema.SEARCH_ITEM_TYPES,
  conditionStatus: schema.CONDITION_STATUSES,
  conditionField: CONDITION_TRACKED_FIELDS,
  conditionChange: CONDITION_CHANGES,
  allergySeverity: schema.ALLERGY_SEVERITIES,
  codeStatus: schema.CODE_STATUSES,
  providerType: schema.PROVIDER_TYPES,
  providerTypes: schema.PROVIDER_TYPES,
  periodType: schema.CARE_PERIOD_TYPES,
  periodTypeShort: schema.CARE_PERIOD_TYPES,
  periodTypeNow: schema.CARE_PERIOD_TYPES,
  insuranceRank: schema.INSURANCE_RANKS,
  sharedField: SHARED_FIELDS,
  repeatPreset: ["none", ...REPEAT_FREQS, "custom"],
  roleInProse: GROUP_ROLE_NAMES,
  roleSees: GROUP_ROLE_NAMES,
  roleChanges: GROUP_ROLE_NAMES,
  reminderLead: REMINDER_LEADS.map(String),
  // The app's own lists (its tests hold `todoWho` and `todoView` to theirs).
  filterName: Object.keys(filterName),
  filterAny: Object.keys(filterAny),
  todoWho: Object.keys(todoWho),
  todoView: Object.keys(todoView),
  todoViewChip: ["own"],
};

describe.each(Object.entries(MAPS))("%s", (map, values) => {
  const of = (text: object) => (text as Record<string, Record<string, string>>)[map] ?? {};

  it("labels every value, and no other, in English and Spanish", () => {
    expect(Object.keys(of(labels.text)).sort()).toEqual([...values].sort());
    expect(Object.keys(of(es.text)).sort()).toEqual([...values].sort());
    for (const value of values) {
      expect(of(labels.text)[value]).toBeTruthy();
      expect(of(es.text)[value]).toBeTruthy();
    }
  });
});

describe("the counted labels", () => {
  it("have each plural form for every value", () => {
    const keys = { searchCount: schema.SEARCH_ITEM_TYPES, repeatUnit: REPEAT_FREQS };
    for (const [map, values] of Object.entries(keys) as ["searchCount" | "repeatUnit", readonly string[]][]) {
      expect(Object.keys(labels.text[map]).sort()).toEqual(plural(values, ["one", "other"]).sort());
      expect(Object.keys(es.text[map]).sort()).toEqual(plural(values, ["many", "one", "other"]).sort());
    }
  });
});

describe("a label in words", () => {
  it("is the language's own, and English's where its labels aren't loaded", () => {
    const loaded = wordsOf(serverText("es", { throwOnMissing: true }), "es");
    expect(labelWords({ medicationForm }, "tablet", loaded)).toBe("Tableta");
    const unloaded = createText({ language: "es", english: [], throwOnMissing: true });
    expect(labelWords({ medicationForm }, "tablet", wordsOf(unloaded, "es"))).toBe("Tablet");
    // It leaves no part of the namespace behind, which would keep the whole from registering.
    expect(unloaded.hasResourceBundle("en", "labels")).toBe(false);
  });
});

import type { PrintedTimeline, SheetChoice, VitalType } from "@caretook/data/schema";
import type { SheetSet } from "./sheetMap";
import type { SheetSymptom } from "./sheetSymptoms";

import { resolveSymptomId, symptomKey, VITAL_TYPES } from "@caretook/data/schema";
import { parseJson } from "../core/json";
import { fitsSheet } from "./sheetMap";
import { isPain } from "./sheetSymptoms";

// What the group's Timeline sheet shows: its own choice read against its catalog, or the standard sheet. Pure.

/** A catalog row, a tombstone too (`replacedById`). */
export type ChoiceSymptom = {
  id: string;
  name: string;
  archived: boolean | number;
  replacedById: string | null;
};

/** What a sheet shows, in the order it has it. */
export type ShownSet = {
  /** The standard sheet, not one chosen. */
  standard: boolean;
  pain: boolean;
  symptoms: readonly SheetSymptom[];
  vitals: readonly VitalType[];
};

/** The vitals of the standard sheet. */
export const STANDARD_VITALS = ["bloodPressure", "temperature", "spo2", "sleep"] as const;

/** The standard sheet with the group's own symptoms on it. */
export const standardSet = (symptoms: readonly SheetSymptom[]): ShownSet => ({
  standard: true,
  pain: true,
  symptoms,
  vitals: STANDARD_VITALS,
});

const isList = (value: unknown): value is unknown[] => Array.isArray(value);

/**
 * A saved choice (JSON text) as far as this app knows it: a symptom or vital it can't read is skipped, as a newer
 * app may have saved one. Null for none, or for what is no choice at all.
 */
export const readChoice = (json: string | null | undefined): SheetChoice | null => {
  const value = json ? parseJson(json) : null;
  if (!value || typeof value !== "object") return null;
  const { pain, symptoms, vitals } = value as Record<string, unknown>;
  if (typeof pain !== "boolean" || !isList(symptoms) || !isList(vitals)) return null;
  return {
    pain,
    symptoms: symptoms.filter((id): id is string => typeof id === "string"),
    vitals: VITAL_TYPES.filter((type) => vitals.includes(type)),
  };
};

/**
 * What the sheet shows of `choice`. A merged symptom is the one it became, once; one archived since is left out, as
 * is pain's row, which has its own strip. All in the app's order, whatever order they were saved in. `standard` when
 * nobody chose, and for a choice no sheet has room for.
 */
export const chosenSet = ({
  choice,
  catalog,
  standard,
}: {
  choice: SheetChoice | null;
  /** In the catalog's order. */
  catalog: readonly ChoiceSymptom[];
  standard: ShownSet;
}): ShownSet => {
  if (!choice) return standard;
  const chosen = new Set(choice.symptoms.map((id) => resolveSymptomId(id, catalog)?.id));
  const symptoms = catalog
    .filter(
      ({ id, name, archived, replacedById }) => chosen.has(id) && !archived && !replacedById && !isPain(name),
    )
    .map(({ id, name }): SheetSymptom => ({ typeId: id, name }));
  const vitals = VITAL_TYPES.filter((type) => choice.vitals.includes(type));
  return fits({ pain: choice.pain, symptoms, vitals })
    ? { standard: false, pain: choice.pain, symptoms, vitals }
    : standard;
};

/** Whether one sheet has room for them all. */
export const fits = ({
  pain,
  symptoms,
  vitals,
}: {
  pain: boolean;
  symptoms: readonly unknown[];
  vitals: readonly VitalType[];
}) => fitsSheet({ pain, symptoms: symptoms.length, vitals: vitals.map((type) => ({ type })) });

/** What the map lays a chosen sheet out by, from what its record says it shows, and nothing else. */
export const sheetSetOf = ({ symptoms, vitals }: Pick<PrintedTimeline, "symptoms" | "vitals">): SheetSet => ({
  symptoms: symptoms.filter(({ box }) => box === "square").length,
  pain: symptoms.some(({ box }) => box === "scale"),
  vitals,
});

// The choosing page's ticks.

/** One thing to tick. */
export type Tick = { kind: "pain" } | { kind: "symptom"; id: string } | { kind: "vital"; type: VitalType };

/** The symptoms there are to choose, in the catalog's order, pain in its place whether or not the group has it. */
export const symptomTicks = (
  catalog: readonly ChoiceSymptom[],
): ({ id: string; name: string } | "pain")[] => {
  const active = catalog.filter(
    ({ name, archived, replacedById }) => !archived && !replacedById && !isPain(name),
  );
  const after = active.findIndex(({ name }) => symptomKey(name) > symptomKey("pain"));
  const at = after < 0 ? active.length : after;
  return [...active.slice(0, at), "pain", ...active.slice(at)];
};

/**
 * What is ticked now, as a choice to save: a symptom the group's catalog has no active row for (the standard sheet
 * may print one) can't be kept.
 */
export const choiceOf = (set: ShownSet, catalog: readonly ChoiceSymptom[]): SheetChoice => {
  const active = new Set(catalog.filter(({ archived }) => !archived).map(({ id }) => id));
  return {
    pain: set.pain,
    symptoms: set.symptoms.flatMap(({ typeId }) => (typeId !== null && active.has(typeId) ? [typeId] : [])),
    vitals: [...set.vitals],
  };
};

export const isTicked = (choice: SheetChoice, tick: Tick) =>
  tick.kind === "pain"
    ? choice.pain
    : tick.kind === "symptom"
      ? choice.symptoms.includes(tick.id)
      : choice.vitals.includes(tick.type);

/** `choice` with one thing ticked or not. */
export const withTick = (choice: SheetChoice, tick: Tick, on: boolean): SheetChoice => {
  if (tick.kind === "pain") return { ...choice, pain: on };
  if (tick.kind === "symptom") {
    const others = choice.symptoms.filter((id) => id !== tick.id);
    return { ...choice, symptoms: on ? [...others, tick.id] : others };
  }
  return {
    ...choice,
    vitals: VITAL_TYPES.filter((type) => (type === tick.type ? on : choice.vitals.includes(type))),
  };
};

/** Whether two choices are the same, in whatever order they name things. */
export const sameChoice = (a: SheetChoice | null, b: SheetChoice | null) => choiceKey(a) === choiceKey(b);
const choiceKey = (choice: SheetChoice | null) =>
  choice &&
  JSON.stringify([
    choice.pain,
    choice.symptoms.map((id) => id.toLowerCase()).sort(),
    VITAL_TYPES.filter((type) => choice.vitals.includes(type)),
  ]);

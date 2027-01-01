import type { MedicationStatus } from "@caretook/data/schema";
import type { Dosing } from "../medications/listedUpdate";
import type { CheckValues } from "./paperKinds";

import { isOtherStrength, isSameName, strengthKey } from "../medications/scannedMedications";
import { isMedicine, partOf } from "./paperKinds";

// A paper's rows against the group's medications: what ticking each one would do. Pure.

/**
 * A paper's row as it stands: its values (the person's edits too) and the printed lines it came from. `told`: those
 * are no plain current order (`ScanRow.told`).
 */
export type PaperRow = { values: CheckValues; source: string; told?: true };

/** A medication of the group, as far as a paper's row is judged by it. */
export type PaperMedication = {
  id: string;
  name: string;
  status: MedicationStatus;
} & Dosing;

/** A medication's strength and directions, as the paper makes them. */
export type PaperDosing = { strength: string | null; directions: string | null };

/**
 * Where a given medicine's doses go: a row of the same paper that adds the medicine (its place among the rows;
 * only while that row is ticked), a medication of the group, or a new one.
 */
export type PaperOnto = { row: number } | { id: string } | "new";

/**
 * What ticking a row does.
 * - `add`: a new medication. `beside`: the group has another form of the medicine. `addStopped`: the paper stops or holds a medicine the group doesn't have; ticked, it is
 *   saved as a stopped one.
 * - `here`: the group has it as the paper says it (a stopped one too, where the paper stops it).
 * - `stop`: the group's current one stops; `line`: the paper's printed words.
 * - `change`: the group's current one, at another strength or with other directions, takes the paper's (`now`).
 * - `pick`: several of the group's have that name, and nobody knows which the paper means: current ones, or for
 *   a given medicine that is none of those, stopped ones.
 * - `given`: its printed doses are logged `onto` a medication. `goesOn`: the medicine is taken at home after.
 * - `none`: no medicine, so nothing here says what its tick does (a contact: `PaperContactTicked`).
 */
export type PaperAct =
  | { act: "add"; beside?: string }
  | { act: "addStopped" }
  | { act: "here"; id: string }
  | { act: "stop"; id: string; was: Dosing; line: string }
  | { act: "change"; id: string; was: Dosing; now: PaperDosing }
  | { act: "pick"; ids: readonly string[] }
  | { act: "given"; onto: PaperOnto; goesOn: boolean }
  | { act: "none" };

const nameOf = ({ values }: PaperRow) => values.name ?? values.nameRead;
const isGiven = ({ values }: PaperRow) => partOf(values) === "given";
const stops = ({ values }: PaperRow) => values.said === "stop";
/** Not taken for now: nothing the group has changes by it, and one it doesn't have isn't saved as one they take. */
const holds = ({ values }: PaperRow) => values.said === "hold";
const dosing = ({ strength, ingredients, directions, schedule, dose }: Dosing): Dosing => ({
  strength,
  ingredients,
  directions,
  schedule,
  dose,
});

/** Directions by what they say: their case, spacing and last full stop aside. */
export const directionsKey = (directions: string | null | undefined) =>
  (directions ?? "").toLowerCase().replace(/\s+/g, " ").replace(/\.$/, "").trim();

/**
 * Whether nothing tells the row from the medication: its strength and its directions each the same, or not
 * said by one of the two.
 */
const isAlike = (row: PaperRow, medication: PaperMedication) =>
  !isOtherStrength(row.values.strength, medication) &&
  (!directionsKey(row.values.directions) ||
    !directionsKey(medication.directions) ||
    directionsKey(row.values.directions) === directionsKey(medication.directions));

/**
 * Whether two names are one medicine's. By the names as written (`isSameName`) where nobody has the list of
 * names; the readers' own (`sameMedicine`) also knows a brand for its generic. `akin`: two forms of one medicine,
 * each a medicine of its own ("metoprolol tartrate", "metoprolol succinate").
 */
export type SameMedicine = {
  (one: string | null | undefined, other: string | null | undefined): boolean;
  akin?: (one: string | null | undefined, other: string | null | undefined) => boolean;
};

/** The pick of a row that means none of the group's medications of its name. */
export const NEW_ONE = "new";

/**
 * Each row's act, in the rows' order, by the group's medications of its name (`same`). `picks`: the
 * medication the person picked for a row in doubt, by the row's place; the row is then judged by that one alone,
 * and so is a given row of the same medicine. `NEW_ONE`: none of them, it is another.
 */
export function paperActs(
  rows: readonly PaperRow[],
  medications: readonly PaperMedication[],
  picks: ReadonlyMap<number, string> = new Map(),
  same: SameMedicine = isSameName,
): PaperAct[] {
  const named = (row: PaperRow) => medications.filter((one) => same(one.name, nameOf(row)));
  /** The medications a row may mean: the picked one, else every current one of its name. */
  const currentOf = (row: PaperRow, at: number) => {
    if (picks.get(at) === NEW_ONE) return [];
    const all = named(row);
    const own = all.filter((one) => one.status === "current");
    // A given medicine may be one the group has stopped (a hospital medicine an earlier paper made).
    const current = own.length || !isGiven(row) ? own : all;
    const picked = current.find((one) => one.id === picks.get(at));
    return picked ? [picked] : current;
  };

  const home = rows.map((row, at): PaperAct | null => {
    if (isGiven(row) || !isMedicine(row.values)) return null;
    const current = currentOf(row, at);
    if (!current.length) {
      if (stops(row) || holds(row)) {
        // A medicine the paper stops and the group has already stopped is as the paper says it. Of several, the
        // one the row fits alone or the person picked; else the person says which.
        const stopped = picks.get(at) === NEW_ONE ? [] : named(row);
        const picked = stopped.find((one) => one.id === picks.get(at));
        const fits = stopped.length > 1 ? stopped.filter((one) => isAlike(row, one)) : stopped;
        const one = picked ?? (fits.length === 1 ? fits[0] : undefined);
        if (one) return { act: "here", id: one.id };
        return stopped.length ? { act: "pick", ids: stopped.map(({ id }) => id) } : { act: "addStopped" };
      }
      const beside = medications.find(
        (one) => one.status === "current" && same.akin?.(one.name, nameOf(row)),
      );
      return { act: "add", ...(beside && { beside: beside.id }) };
    }
    // A dose refused or missed, a medicine on hold, or a line with a word nobody knows, changes nothing taken at home: it is linked.
    if (current.length === 1 && !stops(row) && (row.told || holds(row)))
      return { act: "here", id: current[0]!.id };
    const changes = row.values.said === "change";
    if (!stops(row) && !changes) {
      // Two that fit as well as each other ("Continue metoprolol") are the person's to tell apart.
      const [alike, other] = current.filter((one) => isAlike(row, one));
      if (alike && !other) return { act: "here", id: alike.id };
    }
    const [one, another] = current;
    // Another row is the one the group has, at its own strength: this is a second of it ("warfarin 5 mg, 2 mg").
    if (
      !another &&
      !stops(row) &&
      !changes &&
      !picks.has(at) &&
      rows.some(
        (other) =>
          other !== row &&
          !isGiven(other) &&
          isMedicine(other.values) &&
          !stops(other) &&
          !!strengthKey(other.values.strength) &&
          !!strengthKey(row.values.strength) &&
          !!one!.strength &&
          !isOtherStrength(other.values.strength, one!) &&
          isOtherStrength(row.values.strength, one!) &&
          same(nameOf(other), nameOf(row)),
      )
    )
      return { act: "add", beside: one!.id };
    if (another) return { act: "pick", ids: current.map(({ id }) => id) };
    const was = dosing(one!);
    if (stops(row)) return { act: "stop", id: one!.id, was, line: row.source };
    return {
      act: "change",
      id: one!.id,
      was,
      now: {
        strength: row.values.strength ?? was.strength,
        directions: row.values.directions ?? was.directions,
      },
    };
  });

  return rows.map((row, at): PaperAct => {
    if (!isMedicine(row.values)) return { act: "none" };
    const own = home[at];
    if (own) return own;
    const alike = rows
      .map((other, i) => ({ other, i, act: home[i]?.act }))
      .filter(({ other, act }) => act && same(nameOf(other), nameOf(row)));
    /** The group's own that the medicine's rows for home are judged by, or may mean. */
    const theirs = new Set(
      alike.flatMap(({ i }) => {
        const act = home[i];
        return act && "id" in act ? [act.id] : act?.act === "pick" ? act.ids : [];
      }),
    );
    // One medicine, one record: a home row that adds it takes its hospital doses. Where the rows for home are
    // several medicines ("warfarin 5 mg, 2 mg"), nothing says whose they are: they get a record of their own.
    const [added, second] = alike.filter(({ act }) => act === "add" || act === "addStopped");
    if (added && (second || theirs.size)) return { act: "given", onto: "new", goesOn: false };
    if (added) return { act: "given", onto: { row: added.i }, goesOn: added.act === "add" };
    // Else the one its own pick says, or the one the medicine's rows for home all mean.
    const meant = currentOf(row, at).filter(
      (one, _, all) => all.length === 1 || !theirs.size || theirs.has(one.id),
    );
    const [one, another] = meant;
    if (!one) return { act: "given", onto: "new", goesOn: false };
    // Never a copy of its own beside several: the person says which.
    if (another) return { act: "pick", ids: meant.map(({ id }) => id) };
    return {
      act: "given",
      onto: { id: one.id },
      goesOn: one.status === "current" && !alike.some(({ other }) => stops(other) || holds(other)),
    };
  });
}

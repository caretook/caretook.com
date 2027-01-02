import type {
  MedicationContentInput,
  MedicationIngredients,
  MedicationSchedule,
  MedicationUpdateInput,
} from "@caretook/data/schema";
import type { RecentAction } from "../app-shell/recentActions";
import type { ActionResult, Refusal } from "../core/api";
import type { SyncDb } from "../sync";
import type { AddedMedications, LocalMedication, SyncTx } from "./medications.sync";

import { scan } from "@caretook/data/i18n";
import { offerSchedules, unscheduled } from "./scheduleOffer";
import { ingredientsAfter, medicationTitle, sameSchedule } from "@caretook/data/schema";
import { sameValue } from "../app-shell/editUndo";
import { recordAction } from "../app-shell/recentActions";
import { refuse } from "../core/api";
import { textOf } from "../i18n/text";
import {
  liveMedication,
  liveMedicationIn,
  medicationMissing,
  planMedications,
  planMedicationUpdate,
  removeMedications,
} from "./medications.sync";
import { keptStopDay } from "./scannedMedications";

/**
 * What a list's row writes to the medication the group has: its strength, directions and dose times, or that it was
 * stopped (`stoppedByList`), no more.
 */
type ScannedPatch = Pick<
  MedicationUpdateInput,
  "strength" | "directions" | "status" | "stopReason" | "stoppedOn" | "stopNote"
> & { schedule?: MedicationSchedule };

/**
 * A medication stopped because a list says so, and since when where it does: why, no list tells. Its Undo clears all
 * of it, so a note somebody wrote since (`stopNote`) leaves it stopped.
 */
export const stoppedByList = (day: string | null): Pick<ScannedUpdate, "patch" | "before"> => ({
  patch: { status: "discontinued", stopReason: "other", stoppedOn: day, stopNote: null },
  before: { status: "current" },
});

/**
 * A list's row as an update of a medication the group has (`listedUpdate`): what it writes, and the same keys'
 * values as the review showed them, for the check before the save and for Undo.
 */
/** `strength`: the medication's as the row showed it, whether or not the update writes one. */
export type ScannedUpdate = {
  id: string;
  name: string;
  strength: string | null;
  patch: ScannedPatch;
  before: ScannedPatch;
};

/** `row`: which of the inputs was refused; `update`: which of the updates. `updated`: the medications updated. */
export type ScannedWriteResult =
  ({ ok: true; updated: string[] } & AddedMedications) | (Refusal & { row?: number; update?: number });

/** Whether a medication holds these values now: each as stored, the schedule by what it says. */
export const holds = <Patch extends Partial<LocalMedication>>(medication: LocalMedication, values: Patch) =>
  (Object.keys(values) as (keyof Patch & keyof LocalMedication)[]).every((key) =>
    key === "schedule"
      ? !!values.schedule && sameSchedule(medication.schedule, values.schedule)
      : (medication[key] ?? null) === (values[key] ?? null),
  );

/**
 * Whether the medication is, inside the transaction that writes it, the row that was checked: not written
 * since by anyone (`updatedAt`), and still holding what the check found. A write is planned from a read made
 * before its transaction, so a change that lands between the two would else be written over.
 */
const stands = async (tx: SyncTx, checked: LocalMedication, still: (now: LocalMedication) => boolean) => {
  const now = await liveMedicationIn(tx, checked.id);
  return !!now && now.updatedAt === checked.updatedAt && still(now);
};

/** Ends a transaction, writing none of it: the medication of this update changed since it was checked. */
class ChangedSince extends Error {
  constructor(readonly update: number) {
    super("changed since");
  }
}

/** An update as saved, for its Undo: `wrote` and `before.ingredients` where it wrote a strength. */
type WrittenUpdate = Pick<ScannedUpdate, "id" | "patch"> & {
  before: MedicationUpdateInput;
  wrote?: MedicationIngredients | null;
};

/** Whether a medication is still as the update left it: its ingredients whole, one named since is someone's. */
const asWritten = (now: LocalMedication, { patch, wrote }: WrittenUpdate) =>
  holds(now, patch) && (wrote === undefined || sameValue(now.ingredients, wrote));

/**
 * Undo of the updates, in one local transaction: each medication that still holds what the save wrote gets
 * its values before back. One someone changed since, or that is gone, is left as it is: `left` says so. Each
 * is weighed again inside the transaction, so a change that lands after the check is never written over.
 * One that already has its values before needs no write, and isn't `left`.
 * `refused`: the first write refused for a reason of its own (a viewer's), to be said as it is.
 */
const takeBackUpdates = async (db: SyncDb, updates: readonly WrittenUpdate[]) => {
  const writes: { checked: LocalMedication; update: WrittenUpdate; write: (tx: SyncTx) => Promise<void> }[] =
    [];
  let left = false;
  let refused: Refusal | undefined;
  for (const update of updates) {
    const checked = await liveMedication(db, update.id);
    if (!checked || !asWritten(checked, update)) {
      left = true;
      continue;
    }
    const planned = await planMedicationUpdate(db, update.id, update.before);
    if (planned.ok) {
      if (planned.write) writes.push({ checked, update, write: planned.write });
    }
    // Deleted since the read above: changed since, as one found gone there.
    else if (planned === medicationMissing) left = true;
    else refused ??= planned;
  }
  if (writes.length)
    await db.drizzle.transaction(async (tx) => {
      for (const { checked, update, write } of writes) {
        if (await stands(tx, checked, (now) => asWritten(now, update))) await write(tx);
        else left = true;
      }
    });
  return { left, refused };
};

/**
 * Save a scanned list: its new medications added (`planMedications`) and the ones the group has updated
 * (`planMedicationUpdate`, each with its change entry), all or none, in one local transaction. Every row is
 * checked first, and one refusal refuses them all, naming its row. An update whose medication no longer holds
 * the values the review showed as old (changed here or on another device since) is refused so, and so are two
 * updates of one medication. Each is weighed once more inside the transaction: a change that lands between
 * the check and the write refuses the save the same way, and nothing is written.
 *
 * Records the one action ("2 added, 1 updated"; one alone by its name) with its Undo, which writes each
 * update's old values back, then takes every addition back with its "started" entry. What someone changed or
 * used since stays, and is said. `shown`: the screen shows that Undo itself, so there is no toast. Each one
 * added with no schedule is offered its strip: by that screen (the action's `medicationIds`), else by the next
 * page that shows it. A schedule set there doesn't end this Undo, which is the whole list's (`endAddUndo`).
 */
export async function addScannedMedications(
  db: SyncDb,
  groupId: string,
  inputs: readonly MedicationContentInput[],
  shown?: (action: RecentAction) => void,
  updates: readonly ScannedUpdate[] = [],
  /** The rows nobody answered, which aren't among them: said with what was added. */
  left = 0,
  /** In words, how many were added without the directions nobody said are right: said with it too. */
  unsaid?: string,
): Promise<ScannedWriteResult> {
  const t = textOf(scan);
  const changedSince = (update: number) => ({ ...refuse(t("list.changedSince")), update });
  // Renamed since, it may be another medicine: its name is the one the row showed, or nothing is written.
  const asShown = (medication: LocalMedication, { name, strength, before }: ScannedUpdate) =>
    medication.status === "current" &&
    medication.name === name &&
    (medication.strength ?? null) === strength &&
    holds(medication, before);
  const checked: LocalMedication[] = [];
  for (const [update, one] of updates.entries()) {
    const medication = await liveMedication(db, one.id);
    const twice = updates.findIndex((other) => other.id === one.id) !== update;
    if (twice || !medication || !asShown(medication, one)) return changedSince(update);
    checked.push(medication);
  }
  const added = await planMedications(db, groupId, inputs);
  if (!added.ok) return added;
  const writes: ((tx: SyncTx) => Promise<void>)[] = [added.write];
  const patches = updates.map(({ patch }, update) => {
    if (!patch.stoppedOn) return patch;
    return { ...patch, stoppedOn: keptStopDay(patch.stoppedOn, checked[update]!.startedOn) };
  });
  for (const [update, { id }] of updates.entries()) {
    const planned = await planMedicationUpdate(db, id, patches[update]!);
    if (!planned.ok) return { ...planned, update };
    if (planned.write) writes.push(planned.write);
  }
  try {
    await db.drizzle.transaction(async (tx) => {
      // First, and before any write: every medication is still the row that was checked, or all is refused.
      for (const [update, one] of updates.entries()) {
        const was = checked[update];
        if (!was || !(await stands(tx, was, (now) => asShown(now, one)))) throw new ChangedSince(update);
      }
      for (const write of writes) await write(tx);
    });
  } catch (error) {
    if (error instanceof ChangedSince) return changedSince(error.update);
    throw error;
  }

  const { medications, entries } = added;
  // A strength goes back as the ingredients it was made from: its text alone would lose what the amounts are for.
  const written = updates.map(({ id, before }, update): WrittenUpdate => {
    const patch = patches[update]!;
    if (patch.strength === undefined) return { id, patch, before };
    const { ingredients } = checked[update]!;
    // Not the text too: made from them, it may be longer than a typed strength may be, and be refused.
    return {
      id,
      patch,
      before: { ...before, strength: undefined, ingredients },
      wrote: ingredientsAfter(ingredients, patch),
    };
  });
  const title = (one?: { name: string; strength?: string | null }) =>
    medicationTitle({ name: one?.name ?? "", strength: one?.strength ?? null });
  const [firstAdded] = inputs;
  const [firstUpdated] = updates;
  const label = !updates.length
    ? inputs.length === 1
      ? t("list.addedOne", { name: title(firstAdded) })
      : t("list.added", { count: medications.length })
    : !inputs.length
      ? updates.length === 1
        ? t("list.updatedOne", { name: firstUpdated?.name ?? "" })
        : t("list.updated", { count: updates.length })
      : t("list.addedUpdated", { added: medications.length, updated: updates.length });
  const medicationIds = unscheduled(medications.map((id, at) => ({ id, content: inputs[at] })));
  const action = recordAction({
    groupId,
    quiet: !!shown,
    data: { medicationIds },
    label: [label, left && t("labs.notAdded", { count: left }), unsaid].filter(Boolean).join(" · "),
    toastData: {
      "data-medications-scanned": String(medications.length),
      ...(updates.length > 0 && { "data-medications-updated": String(updates.length) }),
    },
    undo: async (): Promise<ActionResult> => {
      const { left, refused } = await takeBackUpdates(db, written);
      const removed = medications.length
        ? await removeMedications(db, groupId, { medications, entries })
        : ({ ok: true } as const);
      if (!removed.ok) return removed;
      return refused ?? (left ? refuse(t("undoKept")) : removed);
    },
  });
  if (shown) shown(action);
  else offerSchedules({ groupId, medicationIds });
  return { ok: true, medications, entries, updated: updates.map((one) => one.id) };
}

import type {
  MedicationContentInput,
  MedicationSchedule,
  MedicationUpdateInput,
} from "@caretook/data/schema";
import type { RecentAction } from "../app-shell/recentActions";
import type { ActionResult, Refusal } from "../core/api";
import type { SyncDb } from "../sync";
import type { AddedMedications, LocalMedication, SyncTx } from "./medications.sync";

import { scan } from "@caretook/data/i18n";
import { medicationTitle, sameSchedule } from "@caretook/data/schema";
import { recordAction } from "../app-shell/recentActions";
import { refuse } from "../core/api";
import { textOf } from "../i18n/text";
import { liveMedication, planMedications, planMedicationUpdate, removeMedications } from "./medications.sync";

/** What a list's row writes to the medication the group has: its strength, directions and dose times, no more. */
type ScannedPatch = Pick<MedicationUpdateInput, "strength" | "directions"> & {
  schedule?: MedicationSchedule;
};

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
 * Undo of the updates, in one local transaction: each medication that still holds what the save wrote gets
 * its values before back. One someone changed since, or that is gone, is left as it is: `left` says so.
 */
const takeBackUpdates = async (db: SyncDb, updates: readonly ScannedUpdate[]) => {
  const writes: ((tx: SyncTx) => Promise<void>)[] = [];
  let left = false;
  for (const { id, patch, before } of updates) {
    const medication = await liveMedication(db, id);
    const planned =
      medication && holds(medication, patch) ? await planMedicationUpdate(db, id, before) : null;
    if (planned?.ok && planned.write) writes.push(planned.write);
    else left = true;
  }
  if (writes.length)
    await db.drizzle.transaction(async (tx) => {
      for (const write of writes) await write(tx);
    });
  return left;
};

/**
 * Save a scanned list: its new medications added (`planMedications`) and the ones the group has updated
 * (`planMedicationUpdate`, each with its change entry), all or none, in one local transaction. Every row is
 * checked first, and one refusal refuses them all, naming its row. An update whose medication no longer holds
 * the values the review showed as old (changed here or on another device since) is refused so, and so are two
 * updates of one medication.
 *
 * Records the one action ("2 added, 1 updated"; one alone by its name) with its Undo, which writes each
 * update's old values back, then takes every addition back with its "started" entry. What someone changed or
 * used since stays, and is said. `shown`: the screen shows that Undo itself, so there is no toast.
 */
export async function addScannedMedications(
  db: SyncDb,
  groupId: string,
  inputs: readonly MedicationContentInput[],
  shown?: (action: RecentAction) => void,
  updates: readonly ScannedUpdate[] = [],
): Promise<ScannedWriteResult> {
  const t = textOf(scan);
  for (const [update, { id, name, strength, before }] of updates.entries()) {
    const medication = await liveMedication(db, id);
    const twice = updates.findIndex((one) => one.id === id) !== update;
    // Renamed since, it may be another medicine: its name is the one the row showed, or nothing is written.
    const changed =
      !medication ||
      medication.status !== "current" ||
      medication.name !== name ||
      (medication.strength ?? null) !== strength ||
      !holds(medication, before);
    if (twice || changed) return { ...refuse(t("list.changedSince")), update };
  }
  const added = await planMedications(db, groupId, inputs);
  if (!added.ok) return added;
  const writes: ((tx: SyncTx) => Promise<void>)[] = [added.write];
  for (const [update, { id, patch }] of updates.entries()) {
    const planned = await planMedicationUpdate(db, id, patch);
    if (!planned.ok) return { ...planned, update };
    if (planned.write) writes.push(planned.write);
  }
  await db.drizzle.transaction(async (tx) => {
    for (const write of writes) await write(tx);
  });

  const { medications, entries } = added;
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
  const action = recordAction({
    groupId,
    quiet: !!shown,
    label,
    toastData: {
      "data-medications-scanned": String(medications.length),
      ...(updates.length > 0 && { "data-medications-updated": String(updates.length) }),
    },
    undo: async (): Promise<ActionResult> => {
      const left = await takeBackUpdates(db, updates);
      const removed = medications.length
        ? await removeMedications(db, groupId, { medications, entries })
        : ({ ok: true } as const);
      return removed.ok && left ? refuse(t("undoKept")) : removed;
    },
  });
  shown?.(action);
  return { ok: true, medications, entries, updated: updates.map((one) => one.id) };
}

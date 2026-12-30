import type { SyncDb } from "~/lib/sync";
import type { MedicationRow, RecipientRow } from "~/lib/medications/medications.sync";
import type { ProviderRow } from "~/lib/providers/providers.sync";
import type { EntryRow, MemberRow } from "~/lib/timeline/timeline.sync";

import { data } from "react-router";
import { readNoteStart } from "~/lib/live-notes/noteStart.sync";
import { loadSchedulePasses } from "~/lib/medications/medicationPasses.sync";
import {
  medicationEntriesQuery,
  medicationQuery,
  medicationsQuery,
  recipientQuery,
  toMedication,
} from "~/lib/medications/medications.sync";
import { loadMedicationConditions } from "~/lib/profiles/medicationConditions.sync";
import { providerQuery } from "~/lib/providers/providers.sync";
import { membersQuery, readRows } from "~/lib/timeline/timeline.sync";

/**
 * The medication, its notes document and pending updates, its history (doses
 * and changes) and who wrote them, the group's passes, and the recipient (whose time zone the
 * schedule is in). A medication that isn't on the device, is deleted, or is
 * in another group is a 404 with no names. (The group route has already
 * turned away a non-member.)
 */
export async function loadMedication(db: SyncDb, groupId: string, medicationId: string) {
  const medicationRows = await readRows<MedicationRow>(db, medicationQuery(medicationId));
  const medication = medicationRows[0] ? toMedication(medicationRows[0]) : null;
  if (!medication || medication.groupId !== groupId || medication.deletedAt) {
    throw data("Not found", { status: 404 });
  }

  const { hasDocument, initial } = await readNoteStart(db, medicationId, groupId);
  const providerRows = (id: string | null) =>
    id ? readRows<ProviderRow>(db, providerQuery(id)) : Promise.resolve([]);
  const [
    historyRows,
    memberRows,
    recipientRows,
    prescriberRows,
    pharmacyRows,
    passRows,
    conditionRows,
    currentRows,
  ] = await Promise.all([
    readRows<EntryRow>(db, medicationEntriesQuery(medicationId)),
    readRows<MemberRow>(db, membersQuery(groupId)),
    readRows<RecipientRow>(db, recipientQuery(groupId)),
    providerRows(medication.prescriberId),
    providerRows(medication.pharmacyId),
    loadSchedulePasses(db, groupId),
    loadMedicationConditions(db, medicationId),
    readRows<MedicationRow>(db, medicationsQuery(groupId, { status: "current" })),
  ]);

  return {
    medication,
    hasDocument,
    initial,
    // Starting rows for the live queries (stable, so they don't reset each render).
    medicationRows,
    historyRows,
    memberRows,
    // The group's passes (deleted ones too), so the schedule and history read by pass name.
    passRows,
    // The prescriber and pharmacy as the page opens, so they show on the first render.
    providerRows: [...prescriberRows, ...pharmacyRows],
    recipientTimeZone: recipientRows[0]?.time_zone ?? null,
    // The conditions it's for, in the details' For row.
    conditionRows,
    // The current medications, for those that share an ingredient with it.
    currentRows,
  };
}

import type { NamedMedication } from "./MedicationNameLine";
import type { MedicationRow } from "~/lib/medications/medications.sync";

import { MEDICATION_TYPES } from "@caretook/data/domain";
import { MEDICATION_STATUSES } from "@caretook/data/schema";
import { medicationLabel } from "~/lib/medications/medicationEntries";

/** A medication's row as a sheet names it; `row` is missing when it isn't on the device. */
export function namedMedication(
  row: Pick<MedicationRow, "id" | "name" | "strength" | "type" | "status" | "deleted_at"> | undefined,
): NamedMedication {
  const removed = !!row?.deleted_at;
  return {
    id: row?.id ?? null,
    name: medicationLabel(
      row?.name || removed
        ? { name: row?.name ?? "", strength: row?.strength ?? null, deletedAt: row?.deleted_at }
        : null,
    ),
    type: MEDICATION_TYPES.find((type) => type === row?.type) ?? null,
    stopped: (MEDICATION_STATUSES.find((status) => status === row?.status) ?? "current") !== "current",
    removed,
  };
}

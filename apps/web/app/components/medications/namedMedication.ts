import type { NamedMedication } from "./MedicationNameLine";
import type { MedicationRow } from "~/lib/medications/medications.sync";

import { medicationLabel } from "~/lib/medications/medicationEntries";
import { typeAndStatus } from "~/lib/medications/medications.sync";
import { rowStrength } from "~/lib/medications/rowStrength";

/** A medication's row as a sheet names it; `row` is missing when it isn't on the device. */
export function namedMedication(
  row: Pick<MedicationRow, "id" | "name" | "ingredients" | "type" | "status" | "deleted_at"> | undefined,
): NamedMedication {
  const removed = !!row?.deleted_at;
  const { type, status } = typeAndStatus({ type: row?.type ?? null, status: row?.status ?? null });
  return {
    id: row?.id ?? null,
    name: medicationLabel(
      row?.name || removed
        ? { name: row?.name ?? "", strength: row ? rowStrength(row) : null, deletedAt: row?.deleted_at }
        : null,
    ),
    type,
    stopped: status !== "current",
    removed,
  };
}

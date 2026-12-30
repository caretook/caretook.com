import type { NamedMedication } from "./MedicationNameLine";
import type { MedicationRow } from "~/lib/medications/medications.sync";

import { parseIngredients } from "@caretook/data/schema";
import { medicationLabel } from "~/lib/medications/medicationEntries";
import { typeAndStatus } from "~/lib/medications/medications.sync";

/** A medication's row as a sheet names it; `row` is missing when it isn't on the device. `apart`: what tells it from another beside it (`toldApart`). */
export function namedMedication(
  row: Pick<MedicationRow, "id" | "name" | "ingredients" | "type" | "status" | "deleted_at"> | undefined,
  apart?: string | null,
): NamedMedication {
  const removed = !!row?.deleted_at;
  const { type, status } = typeAndStatus({ type: row?.type ?? null, status: row?.status ?? null });
  return {
    id: row?.id ?? null,
    name: medicationLabel(
      row?.name || removed
        ? {
            name: row?.name ?? "",
            ingredients: parseIngredients(row?.ingredients),
            apart,
            deletedAt: row?.deleted_at,
          }
        : null,
    ),
    type,
    stopped: status !== "current",
    removed,
  };
}

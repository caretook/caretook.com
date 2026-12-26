import type { TimelineEntryMedication } from "../../db";

import * as baseModel from "../base";

export const schemaName = "timelineEntryMedicationSchema";

export const dbToModel = (row: TimelineEntryMedication) => row;

// Links are created and removed, never changed. Write through
// entryMedicationService, which checks the entry, its kind and the medication.
export const { create, get, getById, list, remove } = baseModel.getFunctions({ schemaName, dbToModel });

import type { TimelineEntryNeed } from "../../db";

import * as baseModel from "../base";

export const schemaName = "timelineEntryNeedSchema";

export const dbToModel = (row: TimelineEntryNeed) => row;

// Needs are marked and unmarked, never changed. Write through
// entryNeedService, which checks the entry and the role.
export const { create, get, getById, list, remove } = baseModel.getFunctions({ schemaName, dbToModel });

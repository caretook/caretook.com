import type { PrintedSheet } from "../../db";

import * as baseModel from "../base";

export const schemaName = "printedSheetSchema";

export const dbToModel = (row: PrintedSheet) => row;

// Made by a print, never changed or removed. Write through printedSheetService.
export const { create, get, getById, list } = baseModel.getFunctions({ schemaName, dbToModel });

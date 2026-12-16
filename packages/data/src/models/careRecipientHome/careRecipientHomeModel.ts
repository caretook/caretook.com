import type { CareRecipientHome } from "../../db";

import * as baseModel from "../base";

export const schemaName = "careRecipientHomeSchema";

export const dbToModel = (row: CareRecipientHome) => row;

export const { create, get, getById, list, remove, update, upsert } = baseModel.getFunctions({
  schemaName,
  dbToModel,
});

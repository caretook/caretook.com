import type { CareRecipientHomeAddress } from "../../db";

import * as baseModel from "../base";

export const schemaName = "careRecipientHomeAddressSchema";

export const dbToModel = (row: CareRecipientHomeAddress) => row;

export const { create, get, getById, list, remove, update, upsert } = baseModel.getFunctions({
  schemaName,
  dbToModel,
});

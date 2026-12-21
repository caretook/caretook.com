import type { MemberContactNotice } from "../../db";

import * as baseModel from "../base";

export const schemaName = "memberContactNoticeSchema";

export const dbToModel = (row: MemberContactNotice) => row;

export const { create, get, getById, list, remove, update, upsert } = baseModel.getFunctions({
  schemaName,
  dbToModel,
});

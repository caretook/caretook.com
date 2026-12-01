import type { GroupRole } from "../../db";

import * as baseModel from "../base";

export const schemaName = "groupRoleSchema";

export const dbToModel = (row: GroupRole) => row;

// Roles are added, never changed or removed (but with their group).
export const { create, get, getById, list } = baseModel.getFunctions({ schemaName, dbToModel });

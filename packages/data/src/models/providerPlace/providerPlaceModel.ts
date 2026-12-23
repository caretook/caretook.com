import type { ProviderPlace } from "../../db";

import * as baseModel from "../base";

export const schemaName = "providerPlaceSchema";

export const dbToModel = (row: ProviderPlace) => row;

// Links are created and removed, never changed. Write through
// providerPlaceService, which checks the provider and the place.
export const { create, get, getById, list, remove } = baseModel.getFunctions({ schemaName, dbToModel });

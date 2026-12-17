import type { PartialPermissions } from "./types";

import { SYSTEM_ONLY_SCHEMA } from "./blocks";

export const APPS_PERMISSIONS = {
  // Apps that sign people in with their Caretook account, their admins and
  // the terms people accepted for them: written and read directly by
  // registeredAppService, after its own checks.
  registeredAppSchema: SYSTEM_ONLY_SCHEMA,
  registeredAppAdminSchema: SYSTEM_ONLY_SCHEMA,
  registeredAppAcceptanceSchema: SYSTEM_ONLY_SCHEMA,
} as const satisfies PartialPermissions;

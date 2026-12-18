import type { PartialPermissions } from "./types";

import { SYSTEM_ONLY_SCHEMA } from "./blocks";

export const APPS_PERMISSIONS = {
  // Apps that sign people in with their Caretook account, their admins and
  // the terms people accepted for them: written and read directly by
  // registeredAppService, after its own checks.
  registeredAppSchema: SYSTEM_ONLY_SCHEMA,
  registeredAppAdminSchema: SYSTEM_ONLY_SCHEMA,
  registeredAppAcceptanceSchema: SYSTEM_ONLY_SCHEMA,
  // App invites and each app's daily count of them: appInviteService only.
  appInviteSchema: SYSTEM_ONLY_SCHEMA,
  appInviteDaySchema: SYSTEM_ONLY_SCHEMA,
  // Apps turned on for care groups and the roles people have there: appGroupService only.
  registeredAppGroupSchema: SYSTEM_ONLY_SCHEMA,
  registeredAppMemberSchema: SYSTEM_ONLY_SCHEMA,
} as const satisfies PartialPermissions;

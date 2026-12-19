import type { PartialPermissions } from "./types";

import { NOBODY_ENTRY, STAFF_PERMISSION_ENTRY, SYSTEM_ONLY_ENTRY, SYSTEM_ONLY_SCHEMA } from "./blocks";

export const ADMIN_PERMISSIONS = {
  // The staff audit log: append-only. Only the system writes it
  // (adminAuditService.record, inside the action's transaction); staff read
  // it; nobody, the system included, updates or deletes a row.
  adminAuditLogSchema: {
    create: SYSTEM_ONLY_ENTRY,
    read: STAFF_PERMISSION_ENTRY,
    list: STAFF_PERMISSION_ENTRY,
    update: NOBODY_ENTRY,
    delete: NOBODY_ENTRY,
  },

  // Settings changed without a deploy: staff read them; only
  // the system writes them (setSetting, after the capability check).
  appSettingSchema: {
    create: SYSTEM_ONLY_ENTRY,
    read: STAFF_PERMISSION_ENTRY,
    list: STAFF_PERMISSION_ENTRY,
    update: SYSTEM_ONLY_ENTRY,
    delete: NOBODY_ENTRY,
  },

  // The database's environment marker: written once by the migrate script
  // (db/environmentMarker.ts, not a model), never changed or deleted.
  databaseEnvironmentSchema: {
    create: SYSTEM_ONLY_ENTRY,
    read: SYSTEM_ONLY_ENTRY,
    list: SYSTEM_ONLY_ENTRY,
    update: NOBODY_ENTRY,
    delete: NOBODY_ENTRY,
  },

  // Each background job's latest outcome: only the cron wrapper writes it
  // and only the health check reads it, both as the system.
  jobRunSchema: SYSTEM_ONLY_SCHEMA,

  // Server errors per five-minute bucket: only the server's error logs
  // write it and only the health check reads it, both as the system.
  serverErrorCountSchema: SYSTEM_ONLY_SCHEMA,

  // Problem reports: the words and the picture can show health information.
  // Written and read directly by its services, after their own checks.
  problemReportSchema: SYSTEM_ONLY_SCHEMA,

  // Usage events: only usageEventService writes them and only the usage
  // report reads them, directly, after their own checks.
  usageEventSchema: SYSTEM_ONLY_SCHEMA,

  // Daily totals of public page views: only pageCountService writes and reads
  // them, directly; its report checks the reader first.
  pageViewCountSchema: SYSTEM_ONLY_SCHEMA,

  // The devices staff turned notifications on for: only
  // pushSubscriptionService reaches them, directly, after its own check.
  pushSubscriptionSchema: SYSTEM_ONLY_SCHEMA,
} as const satisfies PartialPermissions;

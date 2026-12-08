import type { PartialPermissions } from "./types";

import { ANY_GROUP_ROLE, SYSTEM_ONLY, SYSTEM_ONLY_ENTRY, WRITERS, groupEntry } from "./blocks";

export const APPOINTMENTS_PERMISSIONS = {
  // Repeating appointments and reminders. Any member reads;
  // writers create, edit and (soft) delete. Write through
  // appointmentSeriesService, which writes the visits with the series.
  appointmentSeriesSchema: {
    groupField: "groupId",
    read: groupEntry(ANY_GROUP_ROLE),
    list: groupEntry(ANY_GROUP_ROLE),
    create: { ...groupEntry(WRITERS), fields: { deletedAt: SYSTEM_ONLY } },
    update: {
      ...groupEntry(WRITERS),
      fields: { groupId: SYSTEM_ONLY, recipientId: SYSTEM_ONLY, kind: SYSTEM_ONLY, deletedAt: SYSTEM_ONLY },
    },
    delete: groupEntry(WRITERS),
  },

  // A repeating event's roles on every visit: its needs and standing claims.
  // Any member reads. Writers mark and unmark needs and copy a split's
  // standing claims; a member's own take and release go past these rules
  // (appointmentSeriesRoleModel.holderRow, removeOwnHolder), checked by
  // seriesRoleService. Nothing changes a row.
  appointmentSeriesRoleSchema: {
    groupField: "groupId",
    read: groupEntry(ANY_GROUP_ROLE),
    list: groupEntry(ANY_GROUP_ROLE),
    create: groupEntry(WRITERS),
    update: SYSTEM_ONLY_ENTRY,
    delete: groupEntry(WRITERS),
  },
} as const satisfies PartialPermissions;

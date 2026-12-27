import type { PartialPermissions } from "./types";

import {
  ANY_GROUP_ROLE,
  LOGGERS,
  MANAGERS,
  OWN_ROW_LOGGERS,
  SYSTEM_ONLY,
  SYSTEM_ONLY_ENTRY,
  SYSTEM_ONLY_SCHEMA,
  WRITERS,
  groupEntry,
  groupOwnEntry,
} from "./blocks";

export const TIMELINE_PERMISSIONS = {
  // Loggers add entries (an Easy helper too: timelineEntryService limits
  // them to hand-written kinds and doses). Any writer may edit or delete any
  // entry; an Easy helper only the ones they created (`groupOwn`). Deletes
  // are soft (timelineEntryModel.remove sets deletedAt under this delete
  // permission); hard deletes are system-only (purge).
  timelineEntrySchema: {
    groupField: "groupId",
    read: groupEntry(ANY_GROUP_ROLE),
    list: groupEntry(ANY_GROUP_ROLE),
    create: { ...groupEntry(LOGGERS), fields: { deletedAt: SYSTEM_ONLY } },
    update: {
      ...groupOwnEntry(WRITERS, OWN_ROW_LOGGERS),
      fields: {
        groupId: SYSTEM_ONLY,
        recipientId: SYSTEM_ONLY,
        kind: SYSTEM_ONLY,
        deletedAt: SYSTEM_ONLY,
        via: SYSTEM_ONLY,
      },
    },
    delete: groupOwnEntry(WRITERS, OWN_ROW_LOGGERS),
  },

  // Accepted duplicate uploads of a dose (B-627): written and read directly
  // by timelineEntryService.upsert, never through a model.
  doseDuplicateUploadSchema: SYSTEM_ONLY_SCHEMA,

  // The group's symptom catalog: every member reads it;
  // anyone who may log a symptom may add one (an Easy helper too: a refused
  // log would lose a care observation). Updates are system-only here:
  // symptomTypeService.archive/unarchive check for a writer (`WRITERS`) and
  // write past this map. Rows are removed only with their group.
  symptomTypeSchema: {
    groupField: "groupId",
    read: groupEntry(ANY_GROUP_ROLE),
    list: groupEntry(ANY_GROUP_ROLE),
    create: groupEntry(LOGGERS),
    update: SYSTEM_ONLY_ENTRY,
    delete: SYSTEM_ONLY_ENTRY,
  },

  // The group's own roles, beside the built-in ones, and the built-ins'
  // hidden state: every member reads them, writers add one, owners and admins
  // rename and hide (groupRoleService adds a built-in's row for them). A row
  // never moves group or entry or stands for another built-in; nothing
  // removes one (but with its group, or a here-only one with its entry). An
  // Undo puts a here-only name back past this map (`restoreName`).
  groupRoleSchema: {
    groupField: "groupId",
    read: groupEntry(ANY_GROUP_ROLE),
    list: groupEntry(ANY_GROUP_ROLE),
    create: groupEntry(WRITERS),
    update: {
      ...groupEntry(MANAGERS),
      fields: { groupId: SYSTEM_ONLY, builtin: SYSTEM_ONLY, entryId: SYSTEM_ONLY },
    },
    delete: SYSTEM_ONLY_ENTRY,
  },

  // The people on an entry, by role. Writers add and remove them (a hard
  // delete); any member may take an open role, and release what they took, past
  // this map (`claimRow`, `removeOwnClaim`). An Undo puts a blanked name back
  // (`restoreName`), and nothing else changes a row, so update is the
  // system's. Write through
  // entryMemberService, which checks the entry, the role and the person.
  timelineEntryMemberSchema: {
    groupField: "groupId",
    read: groupEntry(ANY_GROUP_ROLE),
    list: groupEntry(ANY_GROUP_ROLE),
    create: groupEntry(WRITERS),
    update: SYSTEM_ONLY_ENTRY,
    delete: groupEntry(WRITERS),
  },

  // The roles an event needs someone in. Writers mark and unmark them (a hard
  // delete); nothing changes a row. Write through entryNeedService, which
  // checks the entry and the role.
  timelineEntryNeedSchema: {
    groupField: "groupId",
    read: groupEntry(ANY_GROUP_ROLE),
    list: groupEntry(ANY_GROUP_ROLE),
    create: groupEntry(WRITERS),
    update: SYSTEM_ONLY_ENTRY,
    delete: groupEntry(WRITERS),
  },

  // Which events an entry belongs to. Any member reads; writers link and
  // unlink (a hard delete); nothing changes a row. Write through
  // entryEventService, which checks both ends and their kinds.
  timelineEntryEventSchema: {
    groupField: "groupId",
    read: groupEntry(ANY_GROUP_ROLE),
    list: groupEntry(ANY_GROUP_ROLE),
    create: groupEntry(WRITERS),
    update: SYSTEM_ONLY_ENTRY,
    delete: groupEntry(WRITERS),
  },

  // Which medications a paper names. Any member reads; writers link and
  // unlink (a hard delete); nothing changes a row. Write through
  // entryMedicationService, which checks both ends and the entry's kind.
  timelineEntryMedicationSchema: {
    groupField: "groupId",
    read: groupEntry(ANY_GROUP_ROLE),
    list: groupEntry(ANY_GROUP_ROLE),
    create: groupEntry(WRITERS),
    update: SYSTEM_ONLY_ENTRY,
    delete: groupEntry(WRITERS),
  },
} as const satisfies PartialPermissions;

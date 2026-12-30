import type { PartialPermissions } from "./types";

import { ANY_GROUP_ROLE, SYSTEM_ONLY_ENTRY, SYSTEM_ONLY_SCHEMA, WRITERS, groupEntry } from "./blocks";

export const DOCUMENTS_PERMISSIONS = {
  // The recipient's documents. Any member reads (the model's SQL and the
  // streams narrow it to the kinds their role sees); writers add and remove
  // (a soft delete); the document service makes every other change as the system.
  recipientDocumentSchema: {
    groupField: "groupId",
    read: groupEntry(ANY_GROUP_ROLE),
    list: groupEntry(ANY_GROUP_ROLE),
    create: groupEntry(WRITERS),
    update: SYSTEM_ONLY_ENTRY,
    delete: groupEntry(WRITERS),
  },

  // The text read from a file: whoever sees the file reads it (the model's SQL and the
  // streams narrow it); the document service writes it as the system.
  recipientDocumentTextSchema: {
    groupField: "groupId",
    read: groupEntry(ANY_GROUP_ROLE),
    list: groupEntry(ANY_GROUP_ROLE),
    create: SYSTEM_ONLY_ENTRY,
    update: SYSTEM_ONLY_ENTRY,
    delete: SYSTEM_ONLY_ENTRY,
  },

  // A group's wrapped file key: the document service alone, as the system.
  groupFileKeySchema: SYSTEM_ONLY_SCHEMA,

  // Deleted groups' stored objects: queued by the group's deletion, removed by the daily purge.
  storedFileRemovalSchema: SYSTEM_ONLY_SCHEMA,
} as const satisfies PartialPermissions;

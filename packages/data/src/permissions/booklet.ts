import type { PartialPermissions } from "./types";

import { ANY_GROUP_ROLE, BOOKLET_READERS, groupEntry, MANAGERS, SYSTEM_ONLY_ENTRY } from "./blocks";

export const BOOKLET_PERMISSIONS = {
  // What a printed sheet showed, saved by the print. Whoever can open the
  // booklet makes one, a viewer too: it holds only what the page shows them.
  // Nobody changes or removes one; they go with the group. Write through
  // printedSheetService.
  printedSheetSchema: {
    groupField: "groupId",
    read: groupEntry(ANY_GROUP_ROLE),
    list: groupEntry(ANY_GROUP_ROLE),
    create: groupEntry(BOOKLET_READERS),
    update: SYSTEM_ONLY_ENTRY,
    delete: SYSTEM_ONLY_ENTRY,
  },

  // What the group's printed Timeline sheet shows: everyone prints it,
  // owners and admins choose. Write through sheetChoiceService.
  sheetChoiceSchema: {
    groupField: "groupId",
    read: groupEntry(ANY_GROUP_ROLE),
    list: groupEntry(ANY_GROUP_ROLE),
    create: groupEntry(MANAGERS),
    update: groupEntry(MANAGERS),
    delete: groupEntry(MANAGERS),
  },
} as const satisfies PartialPermissions;

import type { LocalProvider } from "./providers.sync";

import { canEditContact } from "@caretook/data/domain";

/**
 * Whether this device's user, with `role` in the group, edits or deletes this
 * person or place (`canEditContact`; the server judges again): one linked to a
 * member follows that member, an emergency contact is an owner's or admin's.
 * Notes, tags and assignments don't ask.
 */
export const mayEditContact = (
  role: Parameters<typeof canEditContact>[0],
  userId: string,
  { emergencyRank, memberId, memberRole }: Pick<LocalProvider, "emergencyRank" | "memberId" | "memberRole">,
) =>
  canEditContact(role, {
    emergencyRank,
    member: memberId ? { isSelf: memberId === userId, role: memberRole } : null,
  });

/**
 * Someone with a role on every visit: a member, or a saved person who isn't one.
 * `contactId` beside a member's id: the role was given to the saved person linked to them.
 */
export type StandingHolder = { userId: string; contactId?: string } | { contactId: string; name: string };

/** Their name: a saved person's own, a member's by `nameOfMember`. */
export const nameOfHolder = (holder: StandingHolder, nameOfMember: (userId: string) => string) =>
  "name" in holder ? holder.name : nameOfMember(holder.userId);

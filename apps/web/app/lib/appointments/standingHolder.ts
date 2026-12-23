/** Someone with a role on every visit: a member, or a saved person without an account. */
export type StandingHolder = { userId: string } | { contactId: string; name: string };

/** Their name: a saved person's own, a member's by `nameOfMember`. */
export const nameOfHolder = (holder: StandingHolder, nameOfMember: (userId: string) => string) =>
  "name" in holder ? holder.name : nameOfMember(holder.userId);

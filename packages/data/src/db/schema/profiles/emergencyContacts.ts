import { z } from "zod";
import { CONTACT_LIMITS, optionalTextZSchema, phoneNumberZSchema } from "../core/contactFields";

// The emergency list (profiles): one order across the group's members (their
// membership's `emergency_rank`) and its saved people (`provider.emergency_rank`).
// Pure and client-safe.

/** One place on the emergency list: a member, or a saved person who isn't one. */
export type EmergencyRef = { kind: "member"; userId: string } | { kind: "contact"; contactId: string };

export const emergencyRefKey = (ref: EmergencyRef) =>
  ref.kind === "member" ? `member:${ref.userId}` : `contact:${ref.contactId}`;

export const MAX_EMERGENCY_CONTACTS = 60;

/**
 * Someone on the list as it's saved: a member, a saved person (with a
 * `phone` when they had none), or someone new, who is saved with it. A new
 * one's `id` is the caller's, so a save sent again adds nobody twice.
 */
export const emergencyPersonZSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("member"), userId: z.uuid() }),
  z.strictObject({ kind: z.literal("contact"), contactId: z.uuid(), phone: phoneNumberZSchema.optional() }),
  z.strictObject({
    kind: z.literal("new"),
    id: z.uuid(),
    name: z.string().trim().min(1, { error: "Enter a name" }).max(CONTACT_LIMITS.name),
    relationship: optionalTextZSchema(CONTACT_LIMITS.relationship),
    phone: phoneNumberZSchema,
  }),
]);
export type EmergencyPerson = z.output<typeof emergencyPersonZSchema>;

const personKey = (person: EmergencyPerson) =>
  person.kind === "new"
    ? emergencyRefKey({ kind: "contact", contactId: person.id })
    : emergencyRefKey(person);

/** The whole list, first to call first, each person at most once; and who is called first of all (left out: as it was). */
export const emergencyListZSchema = z.strictObject({
  people: z
    .array(emergencyPersonZSchema)
    .max(MAX_EMERGENCY_CONTACTS)
    .superRefine((people, ctx) => {
      const seen = new Set<string>();
      people.forEach((person, i) => {
        const key = personKey(person);
        if (seen.has(key)) ctx.addIssue({ code: "custom", path: [i], message: "Listed twice" });
        seen.add(key);
      });
    }),
  primaryUserId: z.uuid().nullish(),
});
export type EmergencyListInput = z.input<typeof emergencyListZSchema>;

type Ranked = { emergencyRank: number | null };

/** What the order needs of a saved person. */
export type RankedContact = Ranked & {
  id: string;
  memberUserId: string | null;
  deletedAt: string | null;
  phones: readonly unknown[] | null;
};

/** Whether a saved person shows on the list as themselves: they have a place, and a phone. */
export const isOnEmergencyList = (contact: Ranked & { phones?: readonly unknown[] | null }) =>
  contact.emergencyRank != null && !!contact.phones?.length;

/**
 * The list in order, from the stored ranks: lowest first; on a tie, members
 * before saved people, then by id. Ranks may have gaps. A saved person linked
 * to one of `members` counts as that member, once, at the better place of the
 * two; any other needs a phone, and not to be deleted. `members` are the
 * group's, all of them.
 */
export const emergencyOrder = (
  members: readonly (Ranked & { userId: string })[],
  contacts: readonly RankedContact[],
): EmergencyRef[] => {
  const ranked = new Map<string, { rank: number; ref: EmergencyRef }>();
  const place = (rank: number, ref: EmergencyRef) => {
    const key = emergencyRefKey(ref);
    if (rank < (ranked.get(key)?.rank ?? Infinity)) ranked.set(key, { rank, ref });
  };
  for (const m of members) {
    if (m.emergencyRank != null) place(m.emergencyRank, { kind: "member", userId: m.userId });
  }
  const memberIds = new Set(members.map((m) => m.userId));
  for (const c of contacts) {
    if (c.emergencyRank == null || c.deletedAt) continue;
    if (c.memberUserId && memberIds.has(c.memberUserId))
      place(c.emergencyRank, { kind: "member", userId: c.memberUserId });
    else if (isOnEmergencyList(c)) place(c.emergencyRank, { kind: "contact", contactId: c.id });
  }
  return [...ranked.values()]
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        (a.ref.kind === b.ref.kind ? 0 : a.ref.kind === "member" ? -1 : 1) ||
        emergencyRefKey(a.ref).localeCompare(emergencyRefKey(b.ref)),
    )
    .map((r) => r.ref);
};

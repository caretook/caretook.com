import { inArray } from "drizzle-orm";
import type { EntryMemberRole } from "../schema";
import { getDb } from "../client";
import {
  entryNeedId,
  entryPersonId,
  timelineEntryMemberSchema,
  timelineEntryNeedSchema,
  userSchema,
} from "../schema";
import { appointmentIdIn } from "./appointments";
import { DEV_GROUP_ID } from "./careGroups";
import { providerIdIn } from "./providers";
import { SEED_ENTRIES, entryId } from "./timelineEntries";

// Who a few of Grandma Edie's seeded entries were with, and the roles her next
// events need someone in (some filled, some open), all fictional: each names a
// seeded entry by its title, or a seeded event as `event:<key>`
// (`appointments.ts`), and a person is a member by email, a saved person by their
// key (`providers.ts`) or a typed name. A member's and a saved person's id is
// derived (`entryPersonId`); a typed name's is fixed and follows list order, so
// append only.

type SeedPerson = { entry: string; role: EntryMemberRole } & (
  { email: string } | { name: string } | { provider: string }
);

export const DEV_FAMILY_ENTRY_MEMBERS: SeedPerson[] = [
  { entry: "Physical therapy", role: "driver", name: "Aunt June" },
  { entry: "Physical therapy", role: "with", email: "member@example.com" },
  { entry: "Primary care visit: Dr. Alvarez", role: "going", email: "caretaker@example.com" },
  { entry: "Primary care visit: Dr. Alvarez", role: "going", email: "member@example.com" },
  { entry: "Phone call with Aunt June", role: "with", name: "Aunt June" },
  { entry: "event:dinner", role: "going", email: "member@example.com" },
  { entry: "event:dinner", role: "going", name: "Aunt June" },
  { entry: "event:library", role: "driver", email: "viewer@example.com" },
  { entry: "event:therapy", role: "going", email: "caretaker@example.com" },
  { entry: "event:patel", role: "going", email: "member@example.com" },
  { entry: "event:patel", role: "phoneSupport", name: "Aunt June" },
  // Bob, the neighbor: saved, with no account.
  { entry: "event:alvarez", role: "driver", provider: "bob" },
];

/** The roles the next events need someone in; a person above fills theirs, the rest are open. */
export const DEV_FAMILY_ENTRY_NEEDS: { entry: `event:${string}`; role: EntryMemberRole }[] = [
  { entry: "event:dinner", role: "going" },
  { entry: "event:dinner", role: "driver" },
  { entry: "event:library", role: "driver" },
  { entry: "event:library", role: "going" },
  { entry: "event:therapy", role: "going" },
  { entry: "event:therapy", role: "driver" },
  { entry: "event:patel", role: "going" },
  { entry: "event:patel", role: "driver" },
  { entry: "event:patel", role: "phoneSupport" },
  { entry: "event:alvarez", role: "going" },
];

const AUTHOR = "member@example.com";

const nameId = (index: number) => `b1d4a6c2-7e35-4f08-9a1b-5c2e8d70${String(1001 + index).padStart(4, "0")}`;

const entryIdOf = (entry: string) => {
  if (entry.startsWith("event:")) return appointmentIdIn(DEV_GROUP_ID, entry.slice("event:".length));
  const at = SEED_ENTRIES.findIndex((e) => e.title === entry);
  if (at < 0) throw new Error(`Seed people name a missing entry: ${entry}`);
  return entryId(at);
};

/** The needed roles as rows (without their author). */
export const needRows = () =>
  DEV_FAMILY_ENTRY_NEEDS.map(({ entry, role }) => {
    const id = entryIdOf(entry);
    return { id: entryNeedId(id, role), groupId: DEV_GROUP_ID, entryId: id, role };
  });

/** The seeded people as rows (without their author); one whose account isn't seeded is left out. */
export const seedRows = (userIds: ReadonlyMap<string, string>) =>
  DEV_FAMILY_ENTRY_MEMBERS.flatMap((person, index) => {
    const row = { groupId: DEV_GROUP_ID, entryId: entryIdOf(person.entry), role: person.role };
    const userId = "email" in person ? (userIds.get(person.email) ?? null) : null;
    const name = "name" in person ? person.name : null;
    const contactId = "provider" in person ? providerIdIn(DEV_GROUP_ID, person.provider) : null;
    if (!userId && !name && !contactId) return [];
    const id = entryPersonId(row.entryId, person.role, { userId, contactId }) ?? nameId(index);
    return [{ ...row, id, userId, name, contactId }];
  });

export const seed = async () => {
  const db = getDb();
  const emails = DEV_FAMILY_ENTRY_MEMBERS.flatMap((p) => ("email" in p ? [p.email] : []));
  const users = await db
    .select({ id: userSchema.id, email: userSchema.email })
    .from(userSchema)
    .where(inArray(userSchema.email, [...new Set([AUTHOR, ...emails])]));
  const userIds = new Map(users.map((u) => [u.email, u.id]));
  const author = userIds.get(AUTHOR);
  if (!author) return;

  await db
    .insert(timelineEntryMemberSchema)
    .values(seedRows(userIds).map((row) => ({ ...row, createdBy: author, updatedBy: author })))
    .onConflictDoNothing({ target: timelineEntryMemberSchema.id });
  await db
    .insert(timelineEntryNeedSchema)
    .values(needRows().map((row) => ({ ...row, createdBy: author, updatedBy: author })))
    .onConflictDoNothing({ target: timelineEntryNeedSchema.id });
};

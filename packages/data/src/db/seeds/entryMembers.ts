import { inArray } from "drizzle-orm";
import type { EntryMemberRole } from "../schema";
import { getDb } from "../client";
import { entryMemberId, timelineEntryMemberSchema, userSchema } from "../schema";
import { DEV_GROUP_ID } from "./careGroups";
import { SEED_ENTRIES, entryId } from "./timelineEntries";

// Who a few of Grandma Pat's seeded entries were with, all fictional: each
// names a seeded entry by its title, and a member by email or a typed name. A
// member's id is derived (`entryMemberId`); a typed name's is fixed and
// follows list order, so append only.

type SeedPerson = { entry: string; role: EntryMemberRole } & ({ email: string } | { name: string });

export const DEV_FAMILY_ENTRY_MEMBERS: SeedPerson[] = [
  { entry: "Physical therapy", role: "driver", name: "Aunt June" },
  { entry: "Physical therapy", role: "with", email: "member@example.com" },
  { entry: "Primary care visit: Dr. Alvarez", role: "going", email: "caretaker@example.com" },
  { entry: "Primary care visit: Dr. Alvarez", role: "going", email: "member@example.com" },
  { entry: "Phone call with Aunt June", role: "phoneSupport", name: "Aunt June" },
];

const AUTHOR = "member@example.com";

const nameId = (index: number) => `b1d4a6c2-7e35-4f08-9a1b-5c2e8d70${String(1001 + index).padStart(4, "0")}`;

/** The seeded people as rows (without their author); one whose account isn't seeded is left out. */
export const seedRows = (userIds: ReadonlyMap<string, string>) =>
  DEV_FAMILY_ENTRY_MEMBERS.flatMap((person, index) => {
    const at = SEED_ENTRIES.findIndex((e) => e.title === person.entry);
    if (at < 0) throw new Error(`Seed people name a missing entry: ${person.entry}`);
    const row = { groupId: DEV_GROUP_ID, entryId: entryId(at), role: person.role };
    const userId = "email" in person ? (userIds.get(person.email) ?? null) : null;
    const name = "name" in person ? person.name : null;
    if (!userId && !name) return [];
    const id = userId ? entryMemberId(row.entryId, person.role, userId) : nameId(index);
    return [{ ...row, id, userId, name }];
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
};

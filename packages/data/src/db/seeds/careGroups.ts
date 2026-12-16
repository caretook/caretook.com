import type { GroupRoleName } from "../../constants";

import { eq, inArray } from "drizzle-orm";
import { SYSTEM_USER } from "../../constants";
import { getDb } from "../client";
import {
  careGroupMemberSchema,
  careGroupSchema,
  careRecipientHomeAddressSchema,
  careRecipientHomeSchema,
  careRecipientSchema,
  userSchema,
} from "../schema";
import { DEV_GROUP_ID } from "./templateGroupIds";

const seedAudits = { createdBy: SYSTEM_USER.id, updatedBy: SYSTEM_USER.id };

// "All the bells and whistles" is one of the two template groups (the other is
// "Just the basics", in basicsGroup.ts): every feature with at least one good
// example, sample pictures and documents. Grandma Edie's.
//
// Fixed ids keep the seed idempotent and easy to reference in dev.
export { DEV_GROUP_ID };
export const DEV_RECIPIENT_ID = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0002";
export const DEV_RECIPIENT_HOME_ID = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0003";
export const DEV_RECIPIENT_HOME_ADDRESS_ID = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0004";
export const DEV_GROUP_NAME = "All the bells and whistles";

// One member per role. admin@example.com (Caretook staff) is deliberately
// not a member: staff get no access to care data by default.
const MEMBERS: { email: string; role: GroupRoleName }[] = [
  { email: "member@example.com", role: "owner" },
  { email: "caretaker@example.com", role: "caretaker" },
  { email: "viewer@example.com", role: "viewer" },
  { email: "easyhelper@example.com", role: "easy_helper" },
  { email: "easyviewer@example.com", role: "easy_viewer" },
];

/** `now`: the seed's instant, the group's creation (a demo copy's dates move from its day). */
export const seed = async (now: number) => {
  const db = getDb();
  const at = new Date(now).toISOString();

  await db
    .insert(careGroupSchema)
    .values({ id: DEV_GROUP_ID, name: DEV_GROUP_NAME, createdAt: at, updatedAt: at, ...seedAudits })
    .onConflictDoNothing({ target: careGroupSchema.id });

  await db
    .insert(careRecipientSchema)
    .values({
      id: DEV_RECIPIENT_ID,
      groupId: DEV_GROUP_ID,
      name: "Edith Ashgrove",
      preferredName: "Grandma Edie",
      dateOfBirth: "1941-03-14",
      timeZone: "America/Los_Angeles",
      ...seedAudits,
    })
    .onConflictDoNothing({ target: careRecipientSchema.id });

  await db
    .insert(careRecipientHomeSchema)
    .values({
      id: DEV_RECIPIENT_HOME_ID,
      groupId: DEV_GROUP_ID,
      recipientId: DEV_RECIPIENT_ID,
      city: "Springfield",
      state: "OR",
      ...seedAudits,
    })
    .onConflictDoNothing({ target: careRecipientHomeSchema.recipientId });

  // A home saved in the app before this seed has its own id.
  const homes = await db
    .select({ homeId: careRecipientHomeSchema.id })
    .from(careRecipientHomeSchema)
    .where(eq(careRecipientHomeSchema.recipientId, DEV_RECIPIENT_ID));
  await db
    .insert(careRecipientHomeAddressSchema)
    .values(
      homes.map(({ homeId }) => ({
        id: DEV_RECIPIENT_HOME_ADDRESS_ID,
        groupId: DEV_GROUP_ID,
        homeId,
        street: "1428 Elm Street",
        zip: "97477",
        ...seedAudits,
      })),
    )
    .onConflictDoNothing({ target: careRecipientHomeAddressSchema.homeId });

  const users = await db
    .select({ id: userSchema.id, email: userSchema.email })
    .from(userSchema)
    .where(
      inArray(
        userSchema.email,
        MEMBERS.map((m) => m.email),
      ),
    );
  const idByEmail = new Map(users.map((u) => [u.email, u.id]));

  const rows = MEMBERS.flatMap(({ email, role }) => {
    const userId = idByEmail.get(email);
    return userId ? [{ groupId: DEV_GROUP_ID, userId, role, ...seedAudits }] : [];
  });

  if (rows.length) {
    await db
      .insert(careGroupMemberSchema)
      .values(rows)
      .onConflictDoNothing({ target: [careGroupMemberSchema.groupId, careGroupMemberSchema.userId] });
  }
};

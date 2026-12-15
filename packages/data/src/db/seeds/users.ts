import type { UserInsert } from "../schema";

import { SYSTEM_USER } from "../../constants";
import { getDb } from "../client";
import { userSchema } from "../schema";

const seedAudits = { createdBy: SYSTEM_USER.id, updatedBy: SYSTEM_USER.id };

// Development accounts only. Never seed real people's data.
export const USERS: UserInsert[] = [
  { email: "admin@example.com", name: "Avery Lindgren", role: "admin", emailVerified: true },
  { email: "member@example.com", name: "Maya Chen", role: "member", emailVerified: true },
  { email: "caretaker@example.com", name: "Jordan Ellis", role: "member", emailVerified: true },
  { email: "viewer@example.com", name: "Leo Martins", role: "member", emailVerified: true },
  // All the bells and whistles' Easy helper and Easy viewer, appended.
  { email: "easyhelper@example.com", name: "Rosa Delgado", role: "member", emailVerified: true },
  { email: "easyviewer@example.com", name: "Walter Hughes", role: "member", emailVerified: true },
];

export const seed = async () => {
  await getDb()
    .insert(userSchema)
    .values(USERS.map((user) => ({ ...user, ...seedAudits })))
    // Idempotent: re-seeding leaves existing rows alone.
    .onConflictDoNothing({ target: userSchema.email });
};

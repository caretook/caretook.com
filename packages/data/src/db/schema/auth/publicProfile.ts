import type { InferSelectModel } from "drizzle-orm";

import { pgTable, text, uuid } from "drizzle-orm/pg-core";
import { userSchema } from "./user";

// What co-members may see of an account (PUBLIC_PROFILE_FIELDS), copied from
// its `user` row by the `user_public_profile` trigger, the only writer: the
// account's row stays the one place a name, picture or avatar is written.
//
// No `timestamps` or `audits`, unlike every other table: PowerSync's first
// snapshot reads every column, so every column here must be one a device may
// have, and an audit would say nothing the account's row doesn't. No checks
// either: the account's row has them.
export const publicProfileSchema = pgTable("public_profile", {
  id: uuid("id")
    .primaryKey()
    .references(() => userSchema.id, { onDelete: "cascade" }),
  name: text("name"),
  image: text("image"),
  avatarColor: text("avatar_color"),
  avatarIcon: text("avatar_icon"),
});

export type PublicProfileSchema = typeof publicProfileSchema;
export type PublicProfile = InferSelectModel<PublicProfileSchema>;

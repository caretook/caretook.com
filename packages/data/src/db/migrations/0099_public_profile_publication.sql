-- Hand-written (a custom migration): co-members' profiles replicate from
-- `public_profile`, and accounts (`user`) leave the publication. Never SET
-- TABLE here: it would remove every other table.
ALTER PUBLICATION "powersync" DROP TABLE "user";--> statement-breakpoint
ALTER PUBLICATION "powersync" ADD TABLE "public_profile" ("id", "name", "image", "avatar_color", "avatar_icon");

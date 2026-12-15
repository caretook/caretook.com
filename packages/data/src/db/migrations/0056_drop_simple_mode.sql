-- Drops the retired simple-mode columns and preference key: "care_group_member"."simple_mode" and
-- "simple_mode_locked", "care_group"."simple_tiles", and the "simpleMode" key in
-- "user"."preferences". Their values live on in the "easy_*" columns and `easyMode`.
ALTER TABLE "care_group_member" DROP COLUMN "simple_mode";--> statement-breakpoint
ALTER TABLE "care_group_member" DROP COLUMN "simple_mode_locked";--> statement-breakpoint
ALTER TABLE "care_group" DROP COLUMN "simple_tiles";--> statement-breakpoint
UPDATE "user" SET "preferences" = "preferences" - 'simpleMode' WHERE "preferences" ? 'simpleMode';

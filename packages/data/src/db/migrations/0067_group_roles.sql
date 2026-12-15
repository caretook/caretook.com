CREATE TABLE "group_role" (
	"id" uuid PRIMARY KEY NOT NULL,
	"group_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL
);
--> statement-breakpoint
ALTER TABLE "timeline_entry_member" DROP CONSTRAINT "timeline_entry_member_role_check";--> statement-breakpoint
ALTER TABLE "timeline_entry_need" DROP CONSTRAINT "timeline_entry_need_role_check";--> statement-breakpoint
ALTER TABLE "group_role" ADD CONSTRAINT "group_role_group_id_care_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."care_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "group_role_group_idx" ON "group_role" USING btree ("group_id");--> statement-breakpoint
ALTER TABLE "timeline_entry_member" ADD CONSTRAINT "timeline_entry_member_role_check" CHECK ("timeline_entry_member"."role" IN ('going', 'driver', 'with', 'phoneSupport', 'gave', 'assisted', 'measured') OR "timeline_entry_member"."role" ~ '^custom-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');--> statement-breakpoint
ALTER TABLE "timeline_entry_need" ADD CONSTRAINT "timeline_entry_need_role_check" CHECK ("timeline_entry_need"."role" IN ('going', 'driver', 'with', 'phoneSupport', 'gave', 'assisted', 'measured') OR "timeline_entry_need"."role" ~ '^custom-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');--> statement-breakpoint
-- Hand-written (not generated): the rows sync to every member of their group
-- (powersync/sync-config.yaml; `pnpm db:roles` sets the column lists).
ALTER PUBLICATION "powersync" ADD TABLE "group_role";

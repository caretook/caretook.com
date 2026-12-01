CREATE TABLE "timeline_entry_need" (
	"id" uuid PRIMARY KEY NOT NULL,
	"group_id" uuid NOT NULL,
	"entry_id" uuid NOT NULL,
	"role" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	CONSTRAINT "timeline_entry_need_entry_role_unique" UNIQUE("entry_id","role"),
	CONSTRAINT "timeline_entry_need_role_check" CHECK ("timeline_entry_need"."role" IN ('going', 'driver', 'with', 'phoneSupport', 'gave', 'assisted', 'measured'))
);
--> statement-breakpoint
ALTER TABLE "timeline_entry_member" ADD COLUMN "claimed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "timeline_entry_need" ADD CONSTRAINT "timeline_entry_need_entry_fk" FOREIGN KEY ("group_id","entry_id") REFERENCES "public"."timeline_entry"("group_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Hand-written (not generated): the rows sync to every member of their group
-- (powersync/sync-config.yaml; `pnpm db:roles` sets the column lists).
ALTER PUBLICATION "powersync" ADD TABLE "timeline_entry_need";

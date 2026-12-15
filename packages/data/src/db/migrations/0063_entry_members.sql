CREATE TABLE "timeline_entry_member" (
	"id" uuid PRIMARY KEY NOT NULL,
	"group_id" uuid NOT NULL,
	"entry_id" uuid NOT NULL,
	"role" text NOT NULL,
	"user_id" uuid,
	"name" text,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	CONSTRAINT "timeline_entry_member_entry_role_user_unique" UNIQUE("entry_id","role","user_id"),
	CONSTRAINT "timeline_entry_member_role_check" CHECK ("timeline_entry_member"."role" IN ('going', 'driver', 'with', 'phoneSupport', 'gave', 'assisted', 'measured')),
	CONSTRAINT "timeline_entry_member_one_person" CHECK (num_nonnulls("timeline_entry_member"."user_id", "timeline_entry_member"."name") = 1)
);
--> statement-breakpoint
ALTER TABLE "timeline_entry_member" ADD CONSTRAINT "timeline_entry_member_entry_fk" FOREIGN KEY ("group_id","entry_id") REFERENCES "public"."timeline_entry"("group_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Hand-written (not generated): the rows sync to every member of their group
-- (powersync/sync-config.yaml; `pnpm db:roles` sets the column lists).
ALTER PUBLICATION "powersync" ADD TABLE "timeline_entry_member";--> statement-breakpoint
-- Hand-written: deleting an entry blanks its typed names and keeps the rows, as
-- `ENTRY_CHILD_SCRUBS` (`domain/sync/entryChildScrubs.ts`) says. A trigger of
-- its own, beside the entry's scrub trigger. AFTER, so a name written while the
-- delete waited for the entry's lock is blanked too.
CREATE FUNCTION scrub_entry_children() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE timeline_entry_member SET name = '' WHERE entry_id = NEW.id AND name <> '';
  RETURN NULL;
END
$$;--> statement-breakpoint
CREATE TRIGGER timeline_entry_scrub_children AFTER UPDATE OF deleted_at ON timeline_entry
  FOR EACH ROW WHEN (NEW.deleted_at IS NOT NULL) EXECUTE FUNCTION scrub_entry_children();

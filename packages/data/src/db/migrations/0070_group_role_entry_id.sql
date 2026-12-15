ALTER TABLE "group_role" ADD COLUMN "entry_id" uuid;--> statement-breakpoint
ALTER TABLE "group_role" ADD CONSTRAINT "group_role_entry_fk" FOREIGN KEY ("group_id","entry_id") REFERENCES "public"."timeline_entry"("group_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "group_role_entry_idx" ON "group_role" USING btree ("entry_id");--> statement-breakpoint
ALTER TABLE "group_role" ADD CONSTRAINT "group_role_entry_or_builtin" CHECK ("group_role"."entry_id" IS NULL OR "group_role"."builtin" IS NULL);--> statement-breakpoint
-- Hand-written: deleting an entry also blanks its here-only roles' names and
-- keeps the rows, as `ENTRY_CHILD_SCRUBS` (`domain/sync/entryChildScrubs.ts`)
-- says. The same trigger as before (0063); AFTER, so a role added while the
-- delete waited for the entry's lock is blanked too.
CREATE OR REPLACE FUNCTION scrub_entry_children() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE timeline_entry_member SET name = '' WHERE entry_id = NEW.id AND name <> '';
  UPDATE group_role SET name = '' WHERE entry_id = NEW.id AND name <> '';
  RETURN NULL;
END
$$;

-- "todo"."event_id" and its "todo_event_fk" leave the Drizzle schema but stay in the database:
-- the code still live, or one rollback away, reads and writes the column. It is nullable, so
-- inserts that no longer name it still work, and the FK's ON DELETE SET NULL ("event_id") keeps
-- it pointing at live events. A later migration drops them; the snapshot already has them gone,
-- so no later generate emits their drop.
SELECT 1;
--> statement-breakpoint
-- The todo's scrub trigger no longer clears "event_id", matching the scrub spec and naming no
-- column a later migration drops. It changes no stored row.
CREATE OR REPLACE FUNCTION scrub_todo() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.deleted_at IS NULL THEN RETURN NEW; END IF;
  NEW.title := '';
  NEW.assignee_name := NULL;
  NEW.provider_id := NULL;
  NEW.medication_id := NULL;
  PERFORM scrub_document(NEW.id);
  RETURN NEW;
END
$$;

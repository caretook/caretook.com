-- Drops the retired "todo"."event_id" and its "todo_event_fk". A todo's links to notes and
-- events are "timeline_entry_todo" rows.
ALTER TABLE "todo" DROP CONSTRAINT IF EXISTS "todo_event_fk";--> statement-breakpoint
ALTER TABLE "todo" DROP COLUMN "event_id";

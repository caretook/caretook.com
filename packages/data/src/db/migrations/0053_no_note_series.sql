-- Series are events only: delete every note series, soft-deleted ones too. Their visits keep
-- their rows; the FK sets their "series_id" to null.
DELETE FROM "appointment_series" WHERE "kind" = 'note';--> statement-breakpoint
ALTER TABLE "appointment_series" DROP CONSTRAINT "appointment_series_kind_check";--> statement-breakpoint
ALTER TABLE "appointment_series" ADD CONSTRAINT "appointment_series_kind_check" CHECK ("appointment_series"."kind" IN ('event'));

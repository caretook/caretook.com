ALTER TABLE "recipient_condition" ADD COLUMN "end_year" integer;--> statement-breakpoint
ALTER TABLE "recipient_condition" ADD COLUMN "end_month" integer;--> statement-breakpoint
ALTER TABLE "recipient_condition" ADD CONSTRAINT "recipient_condition_end_year_check" CHECK ("recipient_condition"."end_year" IS NULL OR ("recipient_condition"."status" = 'resolved' AND "recipient_condition"."end_year" BETWEEN 1900 AND 2100));--> statement-breakpoint
ALTER TABLE "recipient_condition" ADD CONSTRAINT "recipient_condition_end_month_check" CHECK ("recipient_condition"."end_month" IS NULL OR ("recipient_condition"."end_year" IS NOT NULL AND "recipient_condition"."end_month" BETWEEN 1 AND 12));--> statement-breakpoint
-- A delete clears the end too (`SCRUB_SPECS.recipient_condition`).
CREATE OR REPLACE FUNCTION scrub_recipient_condition() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.deleted_at IS NULL THEN RETURN NEW; END IF;
  NEW.name := '';
  NEW.note := NULL;
  NEW.diagnosed_by_id := NULL;
  NEW.since_year := NULL;
  NEW.since_month := NULL;
  NEW.end_year := NULL;
  NEW.end_month := NULL;
  -- Its change entries lose their summaries.
  UPDATE timeline_entry SET details = scrub_entry_details(kind, details, false)
  WHERE group_id = NEW.group_id
    AND kind = 'conditionChange'
    AND details->>'conditionId' = NEW.id::text;
  RETURN NEW;
END
$$;

ALTER TABLE "provider" DROP CONSTRAINT "provider_type_check";--> statement-breakpoint
ALTER TABLE "provider" ADD COLUMN "hours" text;--> statement-breakpoint
ALTER TABLE "provider" ADD CONSTRAINT "provider_type_check" CHECK ("provider"."type" IN ('clinician', 'practice', 'pharmacy', 'lab', 'other', 'aide', 'relative', 'friend', 'neighbor', 'person', 'place'));--> statement-breakpoint
-- As 0051 made it, and the hours go too.
CREATE OR REPLACE FUNCTION scrub_provider() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.deleted_at IS NULL THEN RETURN NEW; END IF;
  NEW.name := '';
  NEW.specialty := NULL;
  NEW.practice_id := NULL;
  NEW.email := NULL;
  NEW.address := NULL;
  NEW.website := NULL;
  NEW.hours := NULL;
  NEW.phones := '[]'::jsonb;
  PERFORM scrub_document(NEW.id);
  RETURN NEW;
END
$$;

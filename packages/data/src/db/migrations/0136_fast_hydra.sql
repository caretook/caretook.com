-- A medication's strength moves into its ingredients: one nameless line holding the text as it was.
-- The "strength" column leaves the Drizzle schema but stays in the database, unread and unwritten:
-- the code still live, or one rollback away, selects it. A later migration drops it; the snapshot
-- already has it gone, so no later generate emits its drop.
ALTER TABLE "medication" ADD COLUMN "ingredients" jsonb;--> statement-breakpoint
UPDATE "medication"
SET "ingredients" = jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('strength', btrim("strength"))))
WHERE btrim("strength") <> '';--> statement-breakpoint
-- A delete clears both.
CREATE OR REPLACE FUNCTION scrub_medication() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.deleted_at IS NULL THEN RETURN NEW; END IF;
  NEW.name := '';
  NEW.strength := NULL;
  NEW.ingredients := NULL;
  NEW.form := NULL;
  NEW.dose := NULL;
  NEW.directions := NULL;
  NEW.reason := NULL;
  NEW.schedule := '{"type": "asNeeded"}'::jsonb;
  NEW.stop_reason := NULL;
  NEW.stop_note := NULL;
  NEW.prescriber_id := NULL;
  NEW.pharmacy_id := NULL;
  NEW.quantity := NULL;
  NEW.refills_left := NULL;
  NEW.rx_number := NULL;
  NEW.type := NULL;
  -- Its change entries lose their summaries, and its deleted doses their slots.
  UPDATE timeline_entry SET details = scrub_entry_details(kind, details, false)
  WHERE group_id = NEW.group_id
    AND details->>'medicationId' = NEW.id::text
    AND (kind = 'medicationChange' OR (kind = 'dose' AND deleted_at IS NOT NULL));
  PERFORM scrub_document(NEW.id);
  RETURN NEW;
END
$$;

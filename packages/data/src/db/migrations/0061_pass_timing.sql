ALTER TABLE "medication_pass" ADD COLUMN "timing" jsonb;
--> statement-breakpoint
-- Hand-written: 0051's `scrub_entry_details` (`scrubEntryDetails`' twin), its
-- `passMoved` branch now keeping `beforeTiming` and `afterTiming` too.
CREATE OR REPLACE FUNCTION scrub_entry_details(kind text, details jsonb, medication_live boolean) RETURNS jsonb
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN details IS NULL OR jsonb_typeof(details) <> 'object' THEN NULL
    WHEN kind = 'dose' AND medication_live
      THEN scrub_jsonb_pick(details, ARRAY['medicationId', 'status', 'scheduledFor', 'passId', 'passLogId'])
    WHEN kind = 'dose' THEN scrub_jsonb_pick(details, ARRAY['medicationId', 'status'])
    WHEN kind = 'medicationChange' AND details->>'change' = 'passMoved'
      THEN scrub_jsonb_pick(details, ARRAY['change', 'passId', 'beforeTime', 'afterTime', 'beforeTiming', 'afterTiming', 'medicationIds'])
        || '{"passName": ""}'::jsonb
    WHEN kind = 'medicationChange' AND NOT medication_live
      THEN scrub_jsonb_pick(details, ARRAY['medicationId', 'change'])
    WHEN kind = 'medicationChange'
      THEN scrub_jsonb_pick(details, ARRAY['medicationId', 'change'])
        || CASE WHEN jsonb_typeof(details->'before') = 'object'
             THEN jsonb_build_object('before', scrub_jsonb_pick(details->'before', ARRAY['schedule', 'dose']))
             ELSE '{}'::jsonb END
        || CASE WHEN jsonb_typeof(details->'after') = 'object'
             THEN jsonb_build_object('after', scrub_jsonb_pick(details->'after', ARRAY['schedule', 'dose']))
             ELSE '{}'::jsonb END
    WHEN kind = 'conditionChange'
      THEN scrub_jsonb_pick(details, ARRAY['conditionId', 'change']) || '{"conditionName": ""}'::jsonb
    ELSE NULL
  END
$$;

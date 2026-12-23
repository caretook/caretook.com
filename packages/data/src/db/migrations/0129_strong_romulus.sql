ALTER TABLE "provider" ADD COLUMN "member_user_id" uuid;--> statement-breakpoint
ALTER TABLE "provider" ADD COLUMN "emergency_rank" integer;--> statement-breakpoint
ALTER TABLE "provider" ADD CONSTRAINT "provider_member_user_id_user_id_fk" FOREIGN KEY ("member_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "provider_member_user_idx" ON "provider" USING btree ("member_user_id");--> statement-breakpoint
-- Hand-written (not generated): what a group sees of a member's account is
-- now only what they ticked for that group (`shared_fields`), so a detail
-- shown through the one answer for all their groups goes, and nothing is
-- ticked for anyone. The account's details themselves are untouched.
UPDATE "member_contact_share" AS s
SET "phones" = CASE WHEN jsonb_array_length(coalesce(m."contact_phones", '[]'::jsonb)) > 0 OR m."shared_fields" ? 'phones' THEN s."phones" END,
    "email" = CASE WHEN m."contact_email" IS NOT NULL OR m."shared_fields" ? 'email' THEN s."email" END,
    "address" = CASE WHEN m."contact_address" IS NOT NULL OR m."shared_fields" ? 'address' THEN s."address" END,
    "updated_at" = now()
FROM "care_group_member" AS m
WHERE m."group_id" = s."group_id" AND m."user_id" = s."user_id"
  AND ((s."phones" IS NOT NULL AND jsonb_array_length(coalesce(m."contact_phones", '[]'::jsonb)) = 0 AND NOT m."shared_fields" ? 'phones')
    OR (s."email" IS NOT NULL AND m."contact_email" IS NULL AND NOT m."shared_fields" ? 'email')
    OR (s."address" IS NOT NULL AND m."contact_address" IS NULL AND NOT m."shared_fields" ? 'address'));--> statement-breakpoint
DELETE FROM "member_contact_share" WHERE "phones" IS NULL AND "email" IS NULL AND "address" IS NULL;--> statement-breakpoint
-- Nobody without a phone the group sees is called in an emergency.
UPDATE "care_group_member" AS m
SET "emergency_rank" = NULL, "is_primary_contact" = false, "emergency_dropped_at" = now(), "updated_at" = now()
WHERE (m."emergency_rank" IS NOT NULL OR m."is_primary_contact")
  AND NOT EXISTS (SELECT 1 FROM "member_contact_share" AS s
    WHERE s."group_id" = m."group_id" AND s."user_id" = m."user_id"
      AND jsonb_array_length(coalesce(s."phones", '[]'::jsonb)) > 0);

ALTER TABLE "waitlist_entry" ADD COLUMN "invited_at" timestamp(3) with time zone;--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD COLUMN "invite_code_id" uuid;--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD CONSTRAINT "waitlist_entry_invite_code_id_access_code_id_fk" FOREIGN KEY ("invite_code_id") REFERENCES "public"."access_code"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "timeline_entry_member" DROP CONSTRAINT "timeline_entry_member_one_person";--> statement-breakpoint
ALTER TABLE "timeline_entry_member" ADD COLUMN "contact_id" uuid;--> statement-breakpoint
ALTER TABLE "timeline_entry_member" ADD CONSTRAINT "timeline_entry_member_contact_fk" FOREIGN KEY ("group_id","contact_id") REFERENCES "public"."provider"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "timeline_entry_member_group_contact_idx" ON "timeline_entry_member" USING btree ("group_id","contact_id");--> statement-breakpoint
ALTER TABLE "timeline_entry_member" ADD CONSTRAINT "timeline_entry_member_entry_role_contact_unique" UNIQUE("entry_id","role","contact_id");--> statement-breakpoint
ALTER TABLE "timeline_entry_member" ADD CONSTRAINT "timeline_entry_member_one_person" CHECK (num_nonnulls("timeline_entry_member"."user_id", "timeline_entry_member"."name", "timeline_entry_member"."contact_id") = 1);
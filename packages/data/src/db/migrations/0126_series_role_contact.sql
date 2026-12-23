DROP INDEX "appointment_series_role_need_unique";--> statement-breakpoint
DROP INDEX "appointment_series_role_holder_unique";--> statement-breakpoint
ALTER TABLE "appointment_series_role" ADD COLUMN "contact_id" uuid;--> statement-breakpoint
ALTER TABLE "appointment_series_role" ADD CONSTRAINT "appointment_series_role_contact_fk" FOREIGN KEY ("group_id","contact_id") REFERENCES "public"."provider"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "appointment_series_role_group_contact_idx" ON "appointment_series_role" USING btree ("group_id","contact_id");--> statement-breakpoint
CREATE UNIQUE INDEX "appointment_series_role_need_unique" ON "appointment_series_role" USING btree ("series_id","role") WHERE "appointment_series_role"."user_id" IS NULL AND "appointment_series_role"."contact_id" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "appointment_series_role_holder_unique" ON "appointment_series_role" USING btree ("series_id","role") WHERE "appointment_series_role"."user_id" IS NOT NULL OR "appointment_series_role"."contact_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "appointment_series_role" ADD CONSTRAINT "appointment_series_role_one_holder" CHECK (num_nonnulls("appointment_series_role"."user_id", "appointment_series_role"."contact_id") <= 1);
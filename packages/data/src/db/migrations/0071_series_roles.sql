-- Every-visit roles on a repeating event. Two hand edits to keep when
-- regenerating: the appointment_series_role_from_series_fk FK is ON DELETE SET
-- NULL ("from_series_id") (Drizzle 0.45 can't express a column-list SET NULL;
-- deleting the series a row was copied from keeps the copy), and the ALTER
-- PUBLICATION at the end.
CREATE TABLE "appointment_series_role" (
	"id" uuid PRIMARY KEY NOT NULL,
	"group_id" uuid NOT NULL,
	"series_id" uuid NOT NULL,
	"role" text NOT NULL,
	"user_id" uuid,
	"from_series_id" uuid,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	CONSTRAINT "appointment_series_role_role_check" CHECK ("appointment_series_role"."role" IN ('going', 'driver', 'with', 'phoneSupport', 'gave', 'assisted', 'measured') OR "appointment_series_role"."role" ~ '^custom-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
);
--> statement-breakpoint
ALTER TABLE "appointment_series_role" ADD CONSTRAINT "appointment_series_role_series_fk" FOREIGN KEY ("group_id","series_id") REFERENCES "public"."appointment_series"("group_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_series_role" ADD CONSTRAINT "appointment_series_role_from_series_fk" FOREIGN KEY ("group_id","from_series_id") REFERENCES "public"."appointment_series"("group_id","id") ON DELETE SET NULL ("from_series_id") ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "appointment_series_role_need_unique" ON "appointment_series_role" USING btree ("series_id","role") WHERE "appointment_series_role"."user_id" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "appointment_series_role_holder_unique" ON "appointment_series_role" USING btree ("series_id","role") WHERE "appointment_series_role"."user_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "appointment_series_role_from_series_idx" ON "appointment_series_role" USING btree ("group_id","from_series_id") WHERE "appointment_series_role"."from_series_id" IS NOT NULL;--> statement-breakpoint
-- Hand-written (not generated): the rows sync to every member of their group
-- (powersync/sync-config.yaml; `pnpm db:roles` sets the column lists).
ALTER PUBLICATION "powersync" ADD TABLE "appointment_series_role";

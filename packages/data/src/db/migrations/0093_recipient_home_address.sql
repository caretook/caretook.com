CREATE TABLE "care_recipient_home_address" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"home_id" uuid NOT NULL,
	"street" text,
	"zip" text,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	CONSTRAINT "care_recipient_home_address_home_id_unique" UNIQUE("home_id"),
	CONSTRAINT "care_recipient_home_address_street_length" CHECK (char_length("care_recipient_home_address"."street") <= 200),
	CONSTRAINT "care_recipient_home_address_zip_length" CHECK (char_length("care_recipient_home_address"."zip") <= 20)
);
--> statement-breakpoint
-- Moved up by hand: the address's (group_id, home_id) foreign key needs it.
ALTER TABLE "care_recipient_home" ADD CONSTRAINT "care_recipient_home_group_id_id_unique" UNIQUE("group_id","id");--> statement-breakpoint
ALTER TABLE "care_recipient_home_address" ADD CONSTRAINT "care_recipient_home_address_group_id_care_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."care_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_recipient_home_address" ADD CONSTRAINT "care_recipient_home_address_home_fk" FOREIGN KEY ("group_id","home_id") REFERENCES "public"."care_recipient_home"("group_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "care_recipient_home_address_group_idx" ON "care_recipient_home_address" USING btree ("group_id");--> statement-breakpoint
-- Hand-written (not generated): the address syncs to the group's writers
-- (powersync/sync-config.yaml).
ALTER PUBLICATION "powersync" ADD TABLE "care_recipient_home_address";

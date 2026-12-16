CREATE TABLE "care_recipient_home" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"recipient_id" uuid NOT NULL,
	"city" text,
	"state" text,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	CONSTRAINT "care_recipient_home_city_length" CHECK (char_length("care_recipient_home"."city") <= 80),
	CONSTRAINT "care_recipient_home_state_length" CHECK (char_length("care_recipient_home"."state") <= 40)
);
--> statement-breakpoint
ALTER TABLE "care_recipient_home" ADD CONSTRAINT "care_recipient_home_group_id_care_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."care_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_recipient_home" ADD CONSTRAINT "care_recipient_home_recipient_fk" FOREIGN KEY ("group_id","recipient_id") REFERENCES "public"."care_recipient"("group_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "care_recipient_home_recipient_unique" ON "care_recipient_home" USING btree ("recipient_id");--> statement-breakpoint
CREATE INDEX "care_recipient_home_group_idx" ON "care_recipient_home" USING btree ("group_id");--> statement-breakpoint
-- Hand-written (not generated): a recipient's home syncs to the group's members
-- (powersync/sync-config.yaml).
ALTER PUBLICATION "powersync" ADD TABLE "care_recipient_home";

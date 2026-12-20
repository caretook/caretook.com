CREATE TABLE "member_contact_notice" (
	"id" uuid PRIMARY KEY NOT NULL,
	"group_id" uuid NOT NULL,
	"fields" jsonb NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL
);
--> statement-breakpoint
ALTER TABLE "care_group_member" ADD COLUMN "contact_phones" jsonb;--> statement-breakpoint
ALTER TABLE "care_group_member" ADD COLUMN "contact_email" text;--> statement-breakpoint
ALTER TABLE "care_group_member" ADD COLUMN "contact_address" text;--> statement-breakpoint
ALTER TABLE "user_contact" ADD COLUMN "shown_to_groups_at" timestamp(3) with time zone;--> statement-breakpoint
ALTER TABLE "member_contact_notice" ADD CONSTRAINT "member_contact_notice_id_care_group_member_id_fk" FOREIGN KEY ("id") REFERENCES "public"."care_group_member"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_contact_notice" ADD CONSTRAINT "member_contact_notice_group_id_care_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."care_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "member_contact_notice_group_idx" ON "member_contact_notice" USING btree ("group_id");
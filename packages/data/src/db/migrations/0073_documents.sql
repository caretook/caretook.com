CREATE TABLE "group_file_key" (
	"group_id" uuid PRIMARY KEY NOT NULL,
	"wrapped_key" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recipient_document" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"recipient_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"mime" text NOT NULL,
	"file_bytes" integer NOT NULL,
	"preview_bytes" integer,
	"file_key" text NOT NULL,
	"preview_key" text,
	"wrapped_key" text NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"deleted_at" timestamp(3) with time zone,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	CONSTRAINT "recipient_document_group_id_id_unique" UNIQUE("group_id","id"),
	CONSTRAINT "recipient_document_kind_check" CHECK ("recipient_document"."kind" IN ('id', 'insurance', 'directive', 'other')),
	CONSTRAINT "recipient_document_mime_check" CHECK ("recipient_document"."mime" IN ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
	CONSTRAINT "recipient_document_state_check" CHECK ("recipient_document"."state" IN ('pending', 'ready')),
	CONSTRAINT "recipient_document_name_check" CHECK (char_length("recipient_document"."name") BETWEEN 1 AND 200),
	CONSTRAINT "recipient_document_bytes_check" CHECK ("recipient_document"."file_bytes" > 0 AND ("recipient_document"."preview_bytes" IS NULL OR "recipient_document"."preview_bytes" > 0)),
	CONSTRAINT "recipient_document_preview_check" CHECK (("recipient_document"."preview_key" IS NULL) = ("recipient_document"."preview_bytes" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "group_file_key" ADD CONSTRAINT "group_file_key_group_id_care_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."care_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipient_document" ADD CONSTRAINT "recipient_document_group_id_care_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."care_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipient_document" ADD CONSTRAINT "recipient_document_recipient_fk" FOREIGN KEY ("group_id","recipient_id") REFERENCES "public"."care_recipient"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "recipient_document_group_idx" ON "recipient_document" USING btree ("group_id");--> statement-breakpoint
CREATE INDEX "recipient_document_created_by_idx" ON "recipient_document" USING btree ("created_by");--> statement-breakpoint
-- Hand-written (not generated): ready documents sync to the group's members
-- (powersync/sync-config.yaml). group_file_key is server only and stays off
-- the publication.
ALTER PUBLICATION "powersync" ADD TABLE "recipient_document";

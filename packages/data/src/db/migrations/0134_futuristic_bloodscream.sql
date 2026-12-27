CREATE TABLE "recipient_document_text" (
	"id" uuid PRIMARY KEY NOT NULL,
	"group_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"audience" text NOT NULL,
	"text" text NOT NULL,
	"pages" integer,
	"pages_read" integer,
	"cut" boolean DEFAULT false NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	CONSTRAINT "recipient_document_text_text_check" CHECK (char_length("recipient_document_text"."text") BETWEEN 1 AND 100000),
	CONSTRAINT "recipient_document_text_pages_check" CHECK (("recipient_document_text"."pages" IS NULL) = ("recipient_document_text"."pages_read" IS NULL) AND ("recipient_document_text"."pages" IS NULL OR "recipient_document_text"."pages_read" BETWEEN 1 AND "recipient_document_text"."pages"))
);
--> statement-breakpoint
-- Moved before the key that names it (generated after it).
ALTER TABLE "recipient_document" ADD CONSTRAINT "recipient_document_visibility_unique" UNIQUE("group_id","id","kind","audience");--> statement-breakpoint
ALTER TABLE "recipient_document_text" ADD CONSTRAINT "recipient_document_text_document_fk" FOREIGN KEY ("group_id","id","kind","audience") REFERENCES "public"."recipient_document"("group_id","id","kind","audience") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
CREATE INDEX "recipient_document_text_group_idx" ON "recipient_document_text" USING btree ("group_id");--> statement-breakpoint
-- Hand-written (not generated): the texts sync to the members who see their files
-- (powersync/sync-config.yaml; `pnpm db:roles` sets the column lists).
ALTER PUBLICATION "powersync" ADD TABLE "recipient_document_text";

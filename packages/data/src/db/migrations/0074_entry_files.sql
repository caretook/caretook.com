ALTER TABLE "recipient_document" DROP CONSTRAINT "recipient_document_kind_check";--> statement-breakpoint
ALTER TABLE "recipient_document" ADD COLUMN "entry_id" uuid;--> statement-breakpoint
ALTER TABLE "recipient_document" ADD CONSTRAINT "recipient_document_entry_fk" FOREIGN KEY ("group_id","entry_id") REFERENCES "public"."timeline_entry"("group_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "recipient_document_entry_idx" ON "recipient_document" USING btree ("entry_id");--> statement-breakpoint
ALTER TABLE "recipient_document" ADD CONSTRAINT "recipient_document_entry_check" CHECK (("recipient_document"."kind" = 'entry') = ("recipient_document"."entry_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "recipient_document" ADD CONSTRAINT "recipient_document_kind_check" CHECK ("recipient_document"."kind" IN ('id', 'insurance', 'directive', 'other', 'entry'));
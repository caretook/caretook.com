ALTER TABLE "recipient_document" DROP CONSTRAINT "recipient_document_kind_check";--> statement-breakpoint
ALTER TABLE "care_group" ADD COLUMN "connectors_files_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "recipient_document" ADD COLUMN "provider_id" uuid;--> statement-breakpoint
ALTER TABLE "recipient_document" ADD COLUMN "medication_id" uuid;--> statement-breakpoint
ALTER TABLE "recipient_document" ADD COLUMN "care_period_id" uuid;--> statement-breakpoint
ALTER TABLE "recipient_document" ADD COLUMN "todo_id" uuid;--> statement-breakpoint
ALTER TABLE "recipient_document" ADD CONSTRAINT "recipient_document_provider_fk" FOREIGN KEY ("group_id","provider_id") REFERENCES "public"."provider"("group_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipient_document" ADD CONSTRAINT "recipient_document_medication_fk" FOREIGN KEY ("group_id","medication_id") REFERENCES "public"."medication"("group_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipient_document" ADD CONSTRAINT "recipient_document_care_period_fk" FOREIGN KEY ("group_id","care_period_id") REFERENCES "public"."care_period"("group_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipient_document" ADD CONSTRAINT "recipient_document_todo_fk" FOREIGN KEY ("group_id","todo_id") REFERENCES "public"."todo"("group_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "recipient_document_provider_idx" ON "recipient_document" USING btree ("provider_id");--> statement-breakpoint
CREATE INDEX "recipient_document_medication_idx" ON "recipient_document" USING btree ("medication_id");--> statement-breakpoint
CREATE INDEX "recipient_document_care_period_idx" ON "recipient_document" USING btree ("care_period_id");--> statement-breakpoint
CREATE INDEX "recipient_document_todo_idx" ON "recipient_document" USING btree ("todo_id");--> statement-breakpoint
ALTER TABLE "recipient_document" ADD CONSTRAINT "recipient_document_note_check" CHECK (num_nonnulls("recipient_document"."provider_id", "recipient_document"."medication_id", "recipient_document"."care_period_id", "recipient_document"."todo_id") = (CASE WHEN "recipient_document"."kind" = 'note' THEN 1 ELSE 0 END));--> statement-breakpoint
ALTER TABLE "recipient_document" ADD CONSTRAINT "recipient_document_kind_check" CHECK ("recipient_document"."kind" IN ('id', 'insurance', 'directive', 'other', 'entry', 'note'));
ALTER TABLE "care_group" ADD COLUMN "document_audience" text DEFAULT 'writers' NOT NULL;--> statement-breakpoint
ALTER TABLE "care_group" ADD COLUMN "entry_file_audience" text DEFAULT 'everyone' NOT NULL;--> statement-breakpoint
ALTER TABLE "recipient_document" ADD COLUMN "audience" text DEFAULT 'everyone' NOT NULL;--> statement-breakpoint
ALTER TABLE "care_group" ADD CONSTRAINT "care_group_document_audience_check" CHECK ("care_group"."document_audience" IN ('everyone', 'writers', 'admins'));--> statement-breakpoint
ALTER TABLE "care_group" ADD CONSTRAINT "care_group_entry_file_audience_check" CHECK ("care_group"."entry_file_audience" IN ('everyone', 'writers', 'admins'));--> statement-breakpoint
ALTER TABLE "recipient_document" ADD CONSTRAINT "recipient_document_audience_check" CHECK ("recipient_document"."audience" IN ('everyone', 'writers', 'admins'));
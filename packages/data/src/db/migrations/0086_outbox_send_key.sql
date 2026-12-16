ALTER TABLE "notification_outbox" ADD COLUMN "send_key" text;--> statement-breakpoint
ALTER TABLE "notification_outbox" ADD COLUMN "body_digest" text;
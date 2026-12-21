ALTER TABLE "push_subscription" ALTER COLUMN "endpoint" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "push_subscription" ALTER COLUMN "p256dh" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "push_subscription" ALTER COLUMN "auth" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "push_subscription" ALTER COLUMN "problem_reports_told_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "push_subscription" ALTER COLUMN "invite_requests_told_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "push_subscription" ADD COLUMN "kind" text DEFAULT 'web' NOT NULL;--> statement-breakpoint
ALTER TABLE "push_subscription" ADD COLUMN "token" text;--> statement-breakpoint
ALTER TABLE "push_subscription" ADD COLUMN "apns_environment" text;--> statement-breakpoint
ALTER TABLE "push_subscription" ADD COLUMN "staff" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Every device before this was a staff member's (admin.push.turnOn).
UPDATE "push_subscription" SET "staff" = true;--> statement-breakpoint
ALTER TABLE "push_subscription" ADD COLUMN "reminders" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "push_subscription" ADD COLUMN "session_id" uuid;--> statement-breakpoint
ALTER TABLE "notification_outbox" ADD COLUMN "channel" text DEFAULT 'email' NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_outbox" ADD COLUMN "recipient_user_id" uuid;--> statement-breakpoint
ALTER TABLE "notification_outbox" ADD COLUMN "push" jsonb;--> statement-breakpoint
ALTER TABLE "push_subscription" ADD CONSTRAINT "push_subscription_session_id_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_outbox" ADD CONSTRAINT "notification_outbox_recipient_user_id_user_id_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "push_subscription_session_id_idx" ON "push_subscription" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "notification_outbox_recipient_user_id_idx" ON "notification_outbox" USING btree ("recipient_user_id");--> statement-breakpoint
ALTER TABLE "push_subscription" ADD CONSTRAINT "push_subscription_token_unique" UNIQUE("token");--> statement-breakpoint
ALTER TABLE "push_subscription" ADD CONSTRAINT "push_subscription_kind_check" CHECK ("push_subscription"."kind" IN ('web', 'fcm', 'apns'));--> statement-breakpoint
ALTER TABLE "push_subscription" ADD CONSTRAINT "push_subscription_apns_environment_check" CHECK ("push_subscription"."apns_environment" IN ('sandbox', 'production'));--> statement-breakpoint
ALTER TABLE "push_subscription" ADD CONSTRAINT "push_subscription_address_check" CHECK (CASE "push_subscription"."kind"
        WHEN 'web' THEN "push_subscription"."endpoint" IS NOT NULL AND "push_subscription"."p256dh" IS NOT NULL AND "push_subscription"."auth" IS NOT NULL AND "push_subscription"."token" IS NULL
        WHEN 'fcm' THEN "push_subscription"."token" IS NOT NULL AND "push_subscription"."endpoint" IS NULL AND "push_subscription"."apns_environment" IS NULL
        ELSE "push_subscription"."token" IS NOT NULL AND "push_subscription"."endpoint" IS NULL AND "push_subscription"."apns_environment" IS NOT NULL
      END);--> statement-breakpoint
ALTER TABLE "notification_outbox" ADD CONSTRAINT "notification_outbox_channel_check" CHECK ("notification_outbox"."channel" IN ('email', 'push'));--> statement-breakpoint
ALTER TABLE "notification_outbox" ADD CONSTRAINT "notification_outbox_push_check" CHECK (("notification_outbox"."channel" = 'push') = ("notification_outbox"."recipient_user_id" IS NOT NULL AND "notification_outbox"."push" IS NOT NULL));
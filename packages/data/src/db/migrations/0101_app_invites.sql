CREATE TABLE "app_invite_day" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"app_id" uuid NOT NULL,
	"day" date NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "app_invite_day_count_check" CHECK ("app_invite_day"."count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "app_invite" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"app_id" uuid NOT NULL,
	"email" text NOT NULL,
	"token_hash" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp(3) with time zone NOT NULL,
	"sent_by" uuid,
	"accepted_by" uuid,
	"responded_at" timestamp(3) with time zone,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	CONSTRAINT "app_invite_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "app_invite_status_check" CHECK ("app_invite"."status" IN ('pending', 'accepted', 'revoked'))
);
--> statement-breakpoint
ALTER TABLE "registered_app_acceptance" ADD COLUMN "at_sign_up" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "app_invite_day" ADD CONSTRAINT "app_invite_day_app_id_registered_app_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."registered_app"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_invite" ADD CONSTRAINT "app_invite_app_id_registered_app_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."registered_app"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_invite" ADD CONSTRAINT "app_invite_sent_by_user_id_fk" FOREIGN KEY ("sent_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_invite" ADD CONSTRAINT "app_invite_accepted_by_user_id_fk" FOREIGN KEY ("accepted_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "app_invite_day_unique" ON "app_invite_day" USING btree ("app_id","day");--> statement-breakpoint
CREATE UNIQUE INDEX "app_invite_pending_unique" ON "app_invite" USING btree ("app_id","email") WHERE "app_invite"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "app_invite_app_idx" ON "app_invite" USING btree ("app_id","created_at");--> statement-breakpoint
CREATE INDEX "app_invite_email_idx" ON "app_invite" USING btree ("email");--> statement-breakpoint
CREATE INDEX "app_invite_sent_by_idx" ON "app_invite" USING btree ("sent_by");--> statement-breakpoint
CREATE INDEX "app_invite_accepted_by_idx" ON "app_invite" USING btree ("accepted_by");
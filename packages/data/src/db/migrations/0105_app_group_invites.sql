DROP INDEX "app_invite_pending_unique";--> statement-breakpoint
ALTER TABLE "app_invite" ADD COLUMN "group_id" uuid;--> statement-breakpoint
ALTER TABLE "app_invite" ADD COLUMN "role" text;--> statement-breakpoint
ALTER TABLE "app_invite" ADD COLUMN "attested_at" timestamp(3) with time zone;--> statement-breakpoint
ALTER TABLE "app_invite" ADD COLUMN "attested_version" text;--> statement-breakpoint
ALTER TABLE "app_invite" ADD CONSTRAINT "app_invite_group_id_care_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."care_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "app_invite_group_pending_unique" ON "app_invite" USING btree ("app_id","group_id","email") WHERE "app_invite"."status" = 'pending' AND "app_invite"."group_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "app_invite_group_idx" ON "app_invite" USING btree ("group_id");--> statement-breakpoint
CREATE UNIQUE INDEX "app_invite_pending_unique" ON "app_invite" USING btree ("app_id","email") WHERE "app_invite"."status" = 'pending' AND "app_invite"."group_id" IS NULL;--> statement-breakpoint
ALTER TABLE "app_invite" ADD CONSTRAINT "app_invite_group_role_check" CHECK (("app_invite"."group_id" IS NULL) = ("app_invite"."role" IS NULL)
        AND ("app_invite"."role" IS NULL OR "app_invite"."role" = 'admin' OR ("app_invite"."role" ~ '^[a-z][a-z0-9_-]{0,39}$'
          AND "app_invite"."role" NOT IN ('owner', 'admin')))
        AND ("app_invite"."role" IS DISTINCT FROM 'admin' OR ("app_invite"."attested_at" IS NOT NULL AND "app_invite"."attested_version" IS NOT NULL)));
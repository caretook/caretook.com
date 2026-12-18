CREATE TABLE "registered_app_group" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"app_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"turned_on_by" uuid,
	"turned_off_at" timestamp(3) with time zone,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	CONSTRAINT "registered_app_group_unique" UNIQUE("app_id","group_id")
);
--> statement-breakpoint
CREATE TABLE "registered_app_member" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"app_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	"given_by" uuid,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	CONSTRAINT "registered_app_member_unique" UNIQUE("app_id","group_id","user_id"),
	CONSTRAINT "registered_app_member_role_check" CHECK ("registered_app_member"."role" ~ '^[a-z][a-z0-9_-]{0,39}$' AND "registered_app_member"."role" NOT IN ('owner', 'admin'))
);
--> statement-breakpoint
ALTER TABLE "registered_app_group" ADD CONSTRAINT "registered_app_group_app_id_registered_app_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."registered_app"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registered_app_group" ADD CONSTRAINT "registered_app_group_group_id_care_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."care_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registered_app_group" ADD CONSTRAINT "registered_app_group_turned_on_by_user_id_fk" FOREIGN KEY ("turned_on_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registered_app_member" ADD CONSTRAINT "registered_app_member_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registered_app_member" ADD CONSTRAINT "registered_app_member_given_by_user_id_fk" FOREIGN KEY ("given_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registered_app_member" ADD CONSTRAINT "registered_app_member_app_group_fk" FOREIGN KEY ("app_id","group_id") REFERENCES "public"."registered_app_group"("app_id","group_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "registered_app_group_group_idx" ON "registered_app_group" USING btree ("group_id");--> statement-breakpoint
CREATE INDEX "registered_app_group_turned_on_by_idx" ON "registered_app_group" USING btree ("turned_on_by");--> statement-breakpoint
CREATE INDEX "registered_app_member_user_idx" ON "registered_app_member" USING btree ("user_id","group_id");--> statement-breakpoint
CREATE INDEX "registered_app_member_given_by_idx" ON "registered_app_member" USING btree ("given_by");
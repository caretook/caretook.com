CREATE TABLE "registered_app_acceptance" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"app_id" uuid NOT NULL,
	"terms_version" integer NOT NULL,
	"accepted_at" timestamp(3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "registered_app_admin" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"app_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "registered_app" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" text NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"home_url" text NOT NULL,
	"logo" "bytea",
	"logo_type" text,
	"terms_url" text NOT NULL,
	"privacy_url" text NOT NULL,
	"terms_version" integer DEFAULT 1 NOT NULL,
	"disabled_at" timestamp(3) with time zone,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	CONSTRAINT "registered_app_client_id_unique" UNIQUE("client_id"),
	CONSTRAINT "registered_app_slug_unique" UNIQUE("slug"),
	CONSTRAINT "registered_app_slug_check" CHECK ("registered_app"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("registered_app"."slug") <= 63),
	CONSTRAINT "registered_app_name_check" CHECK (char_length("registered_app"."name") BETWEEN 1 AND 80),
	CONSTRAINT "registered_app_logo_type_check" CHECK ("registered_app"."logo_type" IN ('image/png', 'image/jpeg', 'image/webp')),
	CONSTRAINT "registered_app_logo_check" CHECK (("registered_app"."logo" IS NULL) = ("registered_app"."logo_type" IS NULL) AND ("registered_app"."logo" IS NULL OR octet_length("registered_app"."logo") <= 262144)),
	CONSTRAINT "registered_app_terms_version_check" CHECK ("registered_app"."terms_version" >= 1)
);
--> statement-breakpoint
ALTER TABLE "registered_app_acceptance" ADD CONSTRAINT "registered_app_acceptance_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registered_app_acceptance" ADD CONSTRAINT "registered_app_acceptance_app_id_registered_app_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."registered_app"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registered_app_admin" ADD CONSTRAINT "registered_app_admin_app_id_registered_app_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."registered_app"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registered_app_admin" ADD CONSTRAINT "registered_app_admin_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registered_app" ADD CONSTRAINT "registered_app_client_id_oauth_client_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."oauth_client"("client_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "registered_app_acceptance_user_app_idx" ON "registered_app_acceptance" USING btree ("user_id","app_id","terms_version");--> statement-breakpoint
CREATE INDEX "registered_app_acceptance_app_idx" ON "registered_app_acceptance" USING btree ("app_id");--> statement-breakpoint
CREATE UNIQUE INDEX "registered_app_admin_unique" ON "registered_app_admin" USING btree ("app_id","user_id");--> statement-breakpoint
CREATE INDEX "registered_app_admin_user_idx" ON "registered_app_admin" USING btree ("user_id");
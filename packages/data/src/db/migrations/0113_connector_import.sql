CREATE TABLE "connector_import" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"imported_by" uuid NOT NULL,
	"client_name" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL
);
--> statement-breakpoint
ALTER TABLE "connector_import_key" ADD COLUMN "import_id" uuid;--> statement-breakpoint
ALTER TABLE "connector_import" ADD CONSTRAINT "connector_import_group_id_care_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."care_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "connector_import_group_created_idx" ON "connector_import" USING btree ("group_id","created_at");--> statement-breakpoint
ALTER TABLE "connector_import_key" ADD CONSTRAINT "connector_import_key_import_id_connector_import_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."connector_import"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "connector_import_key_import_idx" ON "connector_import_key" USING btree ("import_id");
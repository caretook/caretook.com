CREATE TABLE "connector_import_key" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"external_id" text NOT NULL,
	"record_id" uuid NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	CONSTRAINT "connector_import_key_kind_check" CHECK ("connector_import_key"."kind" IN ('note', 'event', 'todo', 'condition', 'provider', 'allergy', 'medication')),
	CONSTRAINT "connector_import_key_external_id_check" CHECK (char_length("connector_import_key"."external_id") BETWEEN 1 AND 200)
);
--> statement-breakpoint
ALTER TABLE "connector_import_key" ADD CONSTRAINT "connector_import_key_group_id_care_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."care_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "connector_import_key_unique" ON "connector_import_key" USING btree ("group_id","kind","external_id");
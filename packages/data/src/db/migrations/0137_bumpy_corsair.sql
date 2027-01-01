CREATE TABLE "printed_sheet" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"code" text NOT NULL,
	"layout_version" integer NOT NULL,
	"shown" jsonb NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	CONSTRAINT "printed_sheet_group_id_code_unique" UNIQUE("group_id","code"),
	CONSTRAINT "printed_sheet_kind_check" CHECK ("printed_sheet"."kind" IN ('timeline', 'todos')),
	CONSTRAINT "printed_sheet_code_check" CHECK ("printed_sheet"."code" ~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$')
);
--> statement-breakpoint
ALTER TABLE "printed_sheet" ADD CONSTRAINT "printed_sheet_group_id_care_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."care_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Hand-written (not generated): the records sync to every member of their group
-- (powersync/sync-config.yaml; `pnpm db:roles` sets the column lists).
ALTER PUBLICATION "powersync" ADD TABLE "printed_sheet";

CREATE TABLE "sheet_choice" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"choice" jsonb NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	CONSTRAINT "sheet_choice_group_id_unique" UNIQUE("group_id")
);
--> statement-breakpoint
ALTER TABLE "sheet_choice" ADD CONSTRAINT "sheet_choice_group_id_care_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."care_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Hand-written (not generated): the choice syncs to every member of its group
-- (powersync/sync-config.yaml; `pnpm db:roles` sets the column lists).
ALTER PUBLICATION "powersync" ADD TABLE "sheet_choice";

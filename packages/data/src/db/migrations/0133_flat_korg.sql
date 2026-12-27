CREATE TABLE "timeline_entry_medication" (
	"id" uuid PRIMARY KEY NOT NULL,
	"group_id" uuid NOT NULL,
	"entry_id" uuid NOT NULL,
	"medication_id" uuid NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	CONSTRAINT "timeline_entry_medication_entry_medication_unique" UNIQUE("entry_id","medication_id")
);
--> statement-breakpoint
ALTER TABLE "timeline_entry_medication" ADD CONSTRAINT "timeline_entry_medication_entry_fk" FOREIGN KEY ("group_id","entry_id") REFERENCES "public"."timeline_entry"("group_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "timeline_entry_medication" ADD CONSTRAINT "timeline_entry_medication_medication_fk" FOREIGN KEY ("group_id","medication_id") REFERENCES "public"."medication"("group_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "timeline_entry_medication_medication_idx" ON "timeline_entry_medication" USING btree ("medication_id");--> statement-breakpoint
-- Hand-written (not generated): the links sync to every member of their group
-- (powersync/sync-config.yaml; `pnpm db:roles` sets the column lists).
ALTER PUBLICATION "powersync" ADD TABLE "timeline_entry_medication";

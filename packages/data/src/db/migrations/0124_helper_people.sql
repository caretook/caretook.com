ALTER TABLE "provider" DROP CONSTRAINT "provider_type_check";--> statement-breakpoint
ALTER TABLE "todo" DROP CONSTRAINT "todo_assignee_check";--> statement-breakpoint
ALTER TABLE "todo" ADD COLUMN "contact_id" uuid;--> statement-breakpoint
ALTER TABLE "todo" ADD CONSTRAINT "todo_contact_fk" FOREIGN KEY ("group_id","contact_id") REFERENCES "public"."provider"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "todo_group_contact_idx" ON "todo" USING btree ("group_id","contact_id");--> statement-breakpoint
ALTER TABLE "provider" ADD CONSTRAINT "provider_type_check" CHECK ("provider"."type" IN ('clinician', 'practice', 'pharmacy', 'lab', 'other', 'aide', 'relative', 'friend', 'neighbor', 'person'));--> statement-breakpoint
ALTER TABLE "todo" ADD CONSTRAINT "todo_assignee_check" CHECK (num_nonnulls("todo"."assignee_id", "todo"."assignee_name", "todo"."contact_id") <= 1);
CREATE TABLE "usage_event" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"group_id" uuid,
	"name" text NOT NULL,
	"fields" jsonb NOT NULL,
	"release" text NOT NULL,
	"occurred_at" timestamp(3) with time zone NOT NULL,
	"received_at" timestamp(3) with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "usage_event" ADD CONSTRAINT "usage_event_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usage_event" ADD CONSTRAINT "usage_event_group_id_care_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."care_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "usage_event_occurred_at_idx" ON "usage_event" USING btree ("occurred_at");--> statement-breakpoint
CREATE INDEX "usage_event_name_occurred_at_idx" ON "usage_event" USING btree ("name","occurred_at");--> statement-breakpoint
CREATE INDEX "usage_event_user_id_idx" ON "usage_event" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "usage_event_group_id_idx" ON "usage_event" USING btree ("group_id");
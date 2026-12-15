CREATE TABLE "problem_report" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"message" text NOT NULL,
	"details" jsonb NOT NULL,
	"picture_sealed" text,
	"status" text DEFAULT 'new' NOT NULL,
	"closed_at" timestamp(3) with time zone,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	CONSTRAINT "problem_report_status_check" CHECK ("problem_report"."status" IN ('new', 'looking', 'done')),
	CONSTRAINT "problem_report_message_check" CHECK (char_length("problem_report"."message") BETWEEN 1 AND 5000),
	CONSTRAINT "problem_report_closed_check" CHECK (("problem_report"."status" = 'done') = ("problem_report"."closed_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "problem_report" ADD CONSTRAINT "problem_report_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "problem_report_status_created_at_idx" ON "problem_report" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "problem_report_user_id_idx" ON "problem_report" USING btree ("user_id");
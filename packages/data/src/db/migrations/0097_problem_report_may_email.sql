ALTER TABLE "problem_report" ADD COLUMN "may_email" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "problem_report" ADD COLUMN "kept_email" text;--> statement-breakpoint
ALTER TABLE "problem_report" ADD CONSTRAINT "problem_report_kept_email_check" CHECK ("problem_report"."kept_email" IS NULL OR "problem_report"."may_email");
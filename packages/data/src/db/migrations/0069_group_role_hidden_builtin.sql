ALTER TABLE "group_role" ADD COLUMN "hidden" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "group_role" ADD COLUMN "builtin" text;--> statement-breakpoint
ALTER TABLE "group_role" ADD CONSTRAINT "group_role_builtin_check" CHECK ("group_role"."builtin" IN ('going', 'driver', 'phoneSupport'));
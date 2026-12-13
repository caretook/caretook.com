CREATE TABLE "job_run" (
	"name" text PRIMARY KEY NOT NULL,
	"last_ok_at" timestamp(3) with time zone,
	"last_failed_at" timestamp(3) with time zone,
	"failed_steps" text DEFAULT '' NOT NULL
);

CREATE TABLE "database_environment" (
	"name" text PRIMARY KEY NOT NULL,
	"written_at" timestamp(3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "database_environment_one_row_idx" ON "database_environment" USING btree ((true));
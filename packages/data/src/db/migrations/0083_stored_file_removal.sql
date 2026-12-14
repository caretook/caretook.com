CREATE TABLE "stored_file_removal" (
	"storage_key" text PRIMARY KEY NOT NULL,
	"queued_at" timestamp(3) with time zone DEFAULT clock_timestamp() NOT NULL
);

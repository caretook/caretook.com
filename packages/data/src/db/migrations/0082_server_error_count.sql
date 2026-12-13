CREATE TABLE "server_error_count" (
	"bucket_start" timestamp(3) with time zone PRIMARY KEY NOT NULL,
	"count" integer NOT NULL
);

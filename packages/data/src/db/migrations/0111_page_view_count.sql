CREATE TABLE "page_view_count" (
	"day" date NOT NULL,
	"page" text NOT NULL,
	"language" text NOT NULL,
	"source" text NOT NULL,
	"views" integer NOT NULL,
	CONSTRAINT "page_view_count_day_page_language_source_pk" PRIMARY KEY("day","page","language","source")
);

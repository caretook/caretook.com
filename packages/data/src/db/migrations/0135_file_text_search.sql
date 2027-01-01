-- Hand-written (search): the text read from a file is parsed once, on write,
-- as `timeline_entry` and `note_document` are (migration 0016): body-like,
-- weight B. The column isn't in the Drizzle schema, so no model returns it,
-- and generated columns aren't replicated. The text's own cap keeps each
-- vector far under Postgres's 1 MB.
ALTER TABLE "recipient_document_text" ADD COLUMN "search_vector" tsvector GENERATED ALWAYS AS (
  setweight(to_tsvector('english'::regconfig, immutable_unaccent("text")), 'B')
) STORED;
--> statement-breakpoint
-- The vectors of one entry's files as one, so words of two files match one
-- search. Postgres refuses a vector over 1 MB, so past 600 kB the files that
-- are left don't count.
CREATE FUNCTION search_vector_add(tsvector, tsvector) RETURNS tsvector
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  AS $$ SELECT CASE WHEN pg_column_size($1) < 600000 THEN $1 || $2 ELSE $1 END $$;
--> statement-breakpoint
CREATE AGGREGATE search_vector_agg(tsvector) (SFUNC = search_vector_add, STYPE = tsvector, INITCOND = '');

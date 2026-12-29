import type { SQL } from "drizzle-orm";
import type { MedicationIngredients, ServerSearchItemType, TimelineEntryKind } from "../db";
import type { Filter } from "../models";
import type { ServiceContext } from "./types";

import { sql } from "drizzle-orm";
import { z } from "zod";
import { dbMayFail, txOrDb } from "../db";
import {
  medicationSchema,
  medicationTitle,
  namedLines,
  providerSchema,
  recipientDocumentSchema,
  recipientDocumentTextSchema,
  SERVER_SEARCH_ITEM_TYPES,
  timelineEntrySchema,
  VITALS,
} from "../db/schema";
import { isError, newError } from "../errors";
import { entryKind } from "../i18n/en/labels/timeline";
import { careGroupModel, recipientDocumentTextModel } from "../models";
import { generateQueryWhere } from "../models/base/queryHelpers";
import { compactPending } from "./noteDocumentService";
import { shownIngredientName } from "../domain/medications/ingredientCase";
import { parseSearch, toTsQuery } from "../domain/search/search";

// Server search over one care group's entries, providers and medications,
// for the API and the assistant (the app searches its device index).
//
// - The query language is the shared parser's (`parseSearch`, `toTsQuery`):
//   the same words, prefixes, phrases and exclusions as on the device.
// - The searchable text has the same fields as `searchDocument.ts` (keep the
//   two in step): a title-like part weighted A and a body-like part weighted
//   B, folded by `immutable_unaccent` and stemmed by Postgres's `english`.
//   An entry's own columns, every document's compacted `text` and the text
//   read from each file (`fileText`) are parsed on write, into the generated
//   `search_vector` columns (migrations 0016 and 0135; drizzle's schema
//   leaves them out, so no model returns them).
//   Names from other tables (medications, linked providers, authors) and
//   vital labels are parsed at query time, once per name; so are the test
//   names on a lab report. Note text is the stored, compacted text: recent typing arrives at the next compaction.
// - Every read is ANDed with the actor's list scope, like the models; a
//   group the actor can't see is `searchService:notFound`.
// - Soft-deleted rows never match. Past providers and stopped medications
//   do, with their `status`.

export const SEARCH_DEFAULT_LIMIT = 20;
export const SEARCH_MAX_LIMIT = 50;

export type SearchOptions = {
  groupId: string;
  q: string;
  /** What to search (default: all three; todos are searched on the device only). */
  scopes?: ServerSearchItemType[];
  /** Entries only: these kinds. */
  kinds?: TimelineEntryKind[];
  /** Entries only: inclusive lower bound on `occurredAt` (ISO 8601). */
  from?: string;
  /** Entries only: exclusive upper bound on `occurredAt` (ISO 8601). */
  to?: string;
  /** Entries only: written by this user. */
  authorId?: string;
  /** Most entries per page, and most providers and medications (1–50, default 20). */
  limit?: number;
  /**
   * The previous result's `nextCursor`: the next page of entries. Providers
   * and medications come with the first page only.
   */
  cursor?: string | null;
  /** Entries only: whether an entry's snippet may show its place (default true); what matches stays the same. */
  placeInSnippet?: boolean;
  /** Entries only: match the texts read from their files too, those the actor sees (default false: a connected assistant is never given them). */
  fileText?: boolean;
};

export type SearchHit = {
  id: string;
  type: ServerSearchItemType;
  /** An entry's kind; null for providers and medications. */
  kind: string | null;
  title: string;
  /** A short passage around the match, plain text (no markup). */
  snippet: string;
  /** Entries only: when it happened (Postgres text; the API makes it ISO 8601). */
  occurredAt: string | null;
  /** A provider's (`current | past`) or a medication's (`current | completed | discontinued`) status. */
  status: string | null;
  /** Higher is better; title matches weigh more than body matches. */
  rank: number;
};

export type SearchResult = {
  entries: SearchHit[];
  nextCursor: string | null;
  providers: SearchHit[];
  medications: SearchHit[];
};

const EMPTY: SearchResult = { entries: [], nextCursor: null, providers: [], medications: [] };

/** A vital reading type → its label ("bloodPressure" → "Blood pressure"), as the device indexes it. */
const VITAL_LABELS = JSON.stringify(Object.fromEntries(Object.entries(VITALS).map(([k, v]) => [k, v.label])));

/** How much of the texts of one entry's files its snippet is looked for in, in characters. */
const FILE_TEXT_SHOWN = 400_000;

/** One passage of about 20 words around the best match, with no highlight markup. */
const HEADLINE_OPTIONS = 'MaxWords=24, MinWords=10, ShortWord=2, MaxFragments=1, StartSel="", StopSel=""';

// ---------------------------------------------------------------------------
// Cursor: the last entry's (rank, occurredAt, id), rank as Postgres text so it
// compares exactly.
// ---------------------------------------------------------------------------

type SearchCursor = { rank: string; occurredAt: string; id: string };

const TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}(:?\d{2})?)$/;
const cursorZSchema = z.tuple([
  z.string().regex(/^-?\d+(\.\d+)?(e-?\d+)?$/),
  z.string().regex(TIMESTAMP_RE),
  z.uuid(),
]);

const encodeCursor = ({ rank, occurredAt, id }: SearchCursor) =>
  Buffer.from(JSON.stringify([rank, occurredAt, id])).toString("base64url");

const decodeCursor = (cursor: string) => {
  try {
    const parsed = cursorZSchema.safeParse(JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")));
    if (parsed.success) return { rank: parsed.data[0], occurredAt: parsed.data[1], id: parsed.data[2] };
  } catch {
    // Falls through to the error below.
  }
  return newError({ code: "searchService:badCursor" });
};

// ---------------------------------------------------------------------------
// SQL
// ---------------------------------------------------------------------------

type HitRow = {
  id: string;
  kind: string | null;
  title: string | null;
  snippet: string | null;
  occurredAt: string | null;
  status: string | null;
  rank: number;
  rankText: string;
  /** A medication hit's, or the one a dose or change names. */
  medicationName?: string | null;
  ingredients?: MedicationIngredients | null;
};

/** A medication's ingredient lines as text in SQL, one per line: their names and strengths, or one of them. */
const lineTexts = (
  ingredients: SQL,
  { value = sql`concat_ws(' ', l.line->>'name', l.line->>'strength')`, named = false } = {},
) => sql`(SELECT string_agg(${value}, E'\n' ORDER BY l.n)
  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(${ingredients}->'lines') = 'array'
    THEN ${ingredients}->'lines' END) WITH ORDINALITY AS l(line, n)
  ${named ? sql`WHERE l.line->>'name' IS NOT NULL` : sql``})`;

const medicationTitleOf = ({ medicationName, ingredients }: HitRow) =>
  medicationName ? medicationTitle({ name: medicationName, ingredients: ingredients ?? null }) : null;

/**
 * A snippet in one line, an ingredient's name in it as it is shown: each ingredient stands on a line of its own
 * in the text searched (`lineTexts`), whose end the passage may cut.
 */
const snippetOf = ({ snippet, ingredients }: HitRow) => {
  const stored = namedLines(ingredients ?? null).map(({ name, strength }) =>
    [name, strength].filter(Boolean).join(" "),
  );
  return (snippet ?? "")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .map((line) => (stored.some((text) => text.startsWith(line)) ? shownIngredientName(line) : line))
    .filter(Boolean)
    .join(" ");
};

const toHit = (type: ServerSearchItemType, row: HitRow): SearchHit => ({
  id: row.id,
  type,
  kind: row.kind,
  title:
    row.title?.trim() ||
    medicationTitleOf(row) ||
    (row.kind ? ((entryKind as Record<string, string>)[row.kind] ?? row.kind) : ""),
  snippet: snippetOf(row),
  occurredAt: row.occurredAt,
  status: row.status,
  rank: Number(row.rank),
});

const searchEntries = async (
  ctx: ServiceContext,
  query: string,
  { groupId, kinds, from, to, authorId, placeInSnippet = true, fileText = false }: SearchOptions,
  limit: number,
  cursor: SearchCursor | null,
) => {
  const range = [
    ...(from ? [{ type: "gte" as const, value: from }] : []),
    ...(to ? [{ type: "lt" as const, value: to }] : []),
  ];
  const filter: Filter<"timelineEntrySchema"> = {
    groupId: { type: "eq", value: groupId },
    deletedAt: { type: "isNull" },
    ...(kinds?.length ? { kind: { type: "inArray", value: kinds } } : {}),
    ...(range.length ? { occurredAt: { type: "and", value: range } } : {}),
    ...(authorId ? { createdBy: { type: "eq", value: authorId } } : {}),
  };
  const where = generateQueryWhere("timelineEntrySchema", "list", { ...ctx, filter });
  if (isError(where)) return where;

  const t = timelineEntrySchema;
  const details = sql`${t.details}`;
  const vitalNames = sql`(SELECT string_agg(${VITAL_LABELS}::jsonb ->> (r.value->>'type'), E'\n')
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(${details}->'readings') = 'array'
        THEN ${details}->'readings' END) AS r(value))`;
  const labNames = sql`(SELECT string_agg(r.value->>'name', E'\n')
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(${details}->'results') = 'array'
        THEN ${details}->'results' END) AS r(value))`;
  const after = cursor
    ? sql`WHERE (h.rank, h.occurred_at, h.id) < (${cursor.rank}::real, ${cursor.occurredAt}::timestamptz, ${cursor.id}::uuid)`
    : sql``;

  // The entries' live files with a text, by the text model's own read rule. Their words are ready (`search_vector`),
  // several files' as one (`search_vector_agg`); the texts themselves are read for a page's snippets alone.
  const [x, file] = [recipientDocumentTextSchema, recipientDocumentSchema];
  const readable = sql`${x} JOIN ${file} ON ${file.id} = ${x.id}
    WHERE ${x.groupId} = ${groupId} AND ${recipientDocumentTextModel.readWhere(ctx.authUser) ?? sql`true`}`;
  const files = fileText
    ? sql`SELECT ${file.entryId} AS entry_id,
            search_vector_agg("recipient_document_text"."search_vector" ORDER BY ${file.createdAt}, ${file.id}) AS v
          FROM ${readable} AND ${file.entryId} IS NOT NULL
          GROUP BY ${file.entryId}`
    : sql`SELECT NULL::uuid AS entry_id, NULL::tsvector AS v WHERE false`;
  const shownFileText = fileText
    ? sql`(SELECT left(string_agg(${x.text}, E'\n' ORDER BY ${file.createdAt}, ${file.id}), ${FILE_TEXT_SHOWN})
            FROM ${readable} AND ${file.entryId} = page.id)`
    : sql`NULL`;

  // The entry's own text, its document's and its files' are parsed on write (the
  // `search_vector` columns); the rest is parsed here, once
  // per medication, linked entry, author, vital, lab results and paperwork entry, never per text row.
  const res = await dbMayFail(
    () =>
      txOrDb(ctx.tx).execute<HitRow>(sql`
        WITH q AS (SELECT to_tsquery('english', ${query}) AS query),
        med AS (
          SELECT m.id::text AS id, m.name, m.ingredients,
            nullif(concat_ws(E'\n', m.name, ${lineTexts(sql`m.ingredients`)}), '') AS text,
            setweight(to_tsvector('english', immutable_unaccent(concat_ws(' ', m.name, ${lineTexts(sql`m.ingredients`)}))), 'A') AS v
          FROM medication m WHERE m.group_id = ${groupId}
        ),
        linked AS (
          SELECT l.entry_id,
            setweight(to_tsvector('english', immutable_unaccent(string_agg(p.name, E'\n'))), 'A') AS v
          FROM timeline_entry_provider l JOIN provider p ON p.id = l.provider_id
          WHERE l.group_id = ${groupId} GROUP BY l.entry_id
        ),
        author AS (
          SELECT u.id, setweight(to_tsvector('english', immutable_unaccent(coalesce(u.name, ''))), 'B') AS v
          FROM "user" u
          WHERE u.id IN (SELECT DISTINCT created_by FROM timeline_entry WHERE group_id = ${groupId})
        ),
        files AS (${files}),
        h AS (
          SELECT ${t.id} AS id, ${t.kind} AS kind, ${t.occurredAt} AS occurred_at, ${t.title} AS title,
            ${details} AS details, ${t.body} AS body, ${t.place} AS place, d.text AS doc_text,
            med.text AS medication, med.name AS med_name, med.ingredients AS med_ingredients, ts_rank(v.doc, q.query) AS rank
          FROM ${t}
          LEFT JOIN note_document d ON d.id = ${t.id}
          LEFT JOIN med ON ${t.kind} IN ('dose', 'medicationChange') AND med.id = ${details}->>'medicationId'
          LEFT JOIN linked ON linked.entry_id = ${t.id}
          LEFT JOIN author ON author.id = ${t.createdBy}
          LEFT JOIN files ON files.entry_id = ${t.id}
          CROSS JOIN q
          CROSS JOIN LATERAL (SELECT
            "timeline_entry"."search_vector"
            || coalesce(d.search_vector, ''::tsvector)
            || coalesce(med.v, ''::tsvector)
            || coalesce(linked.v, ''::tsvector)
            || coalesce(author.v, ''::tsvector)
            || coalesce(files.v, ''::tsvector)
            || CASE WHEN ${t.kind} = 'vital'
                 THEN setweight(to_tsvector('english', coalesce(${vitalNames}, '')), 'A')
                 ELSE ''::tsvector END
            || CASE WHEN ${t.kind} = 'labResults'
                 THEN setweight(to_tsvector('english', immutable_unaccent(coalesce(${labNames}, ''))), 'A')
                 ELSE ''::tsvector END
            || CASE WHEN ${t.kind} = 'paperwork'
                 THEN setweight(to_tsvector('english', immutable_unaccent(coalesce(${details}->>'summary', ''))), 'B')
                 ELSE ''::tsvector END
            || CASE WHEN ${t.kind} = 'conditionChange'
                 THEN setweight(to_tsvector('english', immutable_unaccent(concat_ws(E'\n',
                   ${details}->>'conditionName', ${details}->'before'->>'name'))), 'A')
                 ELSE ''::tsvector END AS doc) v
          WHERE ${where ?? sql`true`} AND v.doc @@ q.query
        ),
        page AS (
          SELECT h.* FROM h ${after}
          ORDER BY h.rank DESC, h.occurred_at DESC, h.id DESC
          LIMIT ${limit + 1}
        ),
        shown AS (
          SELECT page.*,
            CASE WHEN page.kind = 'symptom' THEN page.details->>'name' END AS symptom,
            CASE WHEN page.kind = 'conditionChange' THEN page.details->>'conditionName' END AS condition,
            (SELECT string_agg(${VITAL_LABELS}::jsonb ->> (r.value->>'type'), ', ')
              FROM jsonb_array_elements(CASE WHEN jsonb_typeof(page.details->'readings') = 'array'
                THEN page.details->'readings' END) AS r(value)) AS vitals,
            CASE WHEN page.kind = 'labResults' THEN (SELECT string_agg(r.value->>'name', ', ')
              FROM jsonb_array_elements(CASE WHEN jsonb_typeof(page.details->'results') = 'array'
                THEN page.details->'results' END) AS r(value)) END AS labs,
            concat_ws(E'\n', page.body, page.doc_text, page.details->>'note', page.details->>'stopNote',
              CASE WHEN page.kind = 'paperwork' THEN page.details->>'summary' END, ${placeInSnippet ? sql`page.place` : sql`NULL`},
              ${shownFileText})
              AS text
          FROM page
        )
        SELECT shown.id, shown.kind,
          coalesce(nullif(btrim(shown.title), ''), shown.symptom, shown.vitals, shown.labs,
            shown.condition) AS title,
          shown.med_name AS "medicationName", shown.med_ingredients AS "ingredients",
          shown.occurred_at::text AS "occurredAt", NULL::text AS status,
          shown.rank::float8 AS rank, shown.rank::text AS "rankText",
          ts_headline('english',
            CASE WHEN btrim(shown.text) <> '' THEN shown.text
              ELSE concat_ws(E'\n', shown.title, shown.symptom, shown.vitals, shown.labs, shown.medication, shown.condition) END,
            q.query, ${HEADLINE_OPTIONS}) AS snippet
        FROM shown CROSS JOIN q
        ORDER BY shown.rank DESC, shown.occurred_at DESC, shown.id DESC`),
    "searchService:query",
  );
  if (isError(res)) return res;

  const rows = res.rows.slice(0, limit);
  const last = rows.at(-1);
  return {
    entries: rows.map((row) => toHit("entry", row)),
    nextCursor:
      res.rows.length > limit && last?.occurredAt
        ? encodeCursor({ rank: last.rankText, occurredAt: last.occurredAt, id: last.id })
        : null,
  };
};

const searchProviders = async (ctx: ServiceContext, query: string, groupId: string, limit: number) => {
  const where = generateQueryWhere("providerSchema", "list", {
    ...ctx,
    filter: { groupId: { type: "eq", value: groupId }, deletedAt: { type: "isNull" } },
  });
  if (isError(where)) return where;

  const p = providerSchema;
  const title = sql`concat_ws(E'\n', ${p.name}, ${p.specialty})`;
  const body = sql`concat_ws(E'\n', pl.names, d.text)`;
  const vector = sql`setweight(to_tsvector('english', immutable_unaccent(${title})), 'A')
    || setweight(to_tsvector('english', immutable_unaccent(coalesce(pl.names, ''))), 'B')
    || coalesce(d.search_vector, ''::tsvector)`;
  const res = await dbMayFail(
    () =>
      txOrDb(ctx.tx).execute<HitRow>(sql`
        WITH q AS (SELECT to_tsquery('english', ${query}) AS query),
        h AS (
          SELECT ${p.id} AS id, ${p.name} AS name, ${p.status} AS status, ${title} AS title_text,
            ${body} AS body_text, ts_rank(v.doc, q.query) AS rank
          FROM ${p}
          LEFT JOIN LATERAL (
            SELECT string_agg(place.name, ', ' ORDER BY place.name, place.id) AS names
            FROM provider_place l JOIN provider place ON place.id = l.place_id
            WHERE l.provider_id = ${p.id} AND l.group_id = ${p.groupId} AND place.deleted_at IS NULL
          ) pl ON true
          LEFT JOIN note_document d ON d.id = ${p.id}
          CROSS JOIN q
          CROSS JOIN LATERAL (SELECT ${vector} AS doc) v
          WHERE ${where ?? sql`true`} AND v.doc @@ q.query
          ORDER BY rank DESC, ${p.name}, ${p.id}
          LIMIT ${limit}
        )
        SELECT h.id, NULL::text AS kind, h.name AS title, NULL::text AS "occurredAt", h.status,
          h.rank::float8 AS rank, h.rank::text AS "rankText",
          ts_headline('english', CASE WHEN btrim(h.body_text) <> '' THEN h.body_text ELSE h.title_text END,
            q.query, ${HEADLINE_OPTIONS}) AS snippet
        FROM h CROSS JOIN q
        ORDER BY h.rank DESC, h.name, h.id`),
    "searchService:query",
  );
  return isError(res) ? res : res.rows.map((row) => toHit("provider", row));
};

const searchMedications = async (ctx: ServiceContext, query: string, groupId: string, limit: number) => {
  const where = generateQueryWhere("medicationSchema", "list", {
    ...ctx,
    filter: { groupId: { type: "eq", value: groupId }, deletedAt: { type: "isNull" } },
  });
  if (isError(where)) return where;

  const m = medicationSchema;
  // The strengths rank with the name; the ingredients' own names with the text about it.
  const title = sql`concat_ws(E'\n', ${m.name}, ${lineTexts(sql`${m.ingredients}`, { value: sql`l.line->>'strength'` })})`;
  const about = sql`concat_ws(E'\n', ${lineTexts(sql`${m.ingredients}`, { named: true })}, ${m.reason}, ${m.directions})`;
  const body = sql`concat_ws(E'\n', ${about}, d.text)`;
  const vector = sql`setweight(to_tsvector('english', immutable_unaccent(${title})), 'A')
    || setweight(to_tsvector('english', immutable_unaccent(${about})), 'B')
    || coalesce(d.search_vector, ''::tsvector)`;
  const res = await dbMayFail(
    () =>
      txOrDb(ctx.tx).execute<HitRow>(sql`
        WITH q AS (SELECT to_tsquery('english', ${query}) AS query),
        h AS (
          SELECT ${m.id} AS id, ${m.name} AS name, ${m.ingredients} AS ingredients, ${m.status} AS status,
            ${title} AS title_text, ${body} AS body_text, ts_rank(v.doc, q.query) AS rank
          FROM ${m}
          LEFT JOIN note_document d ON d.id = ${m.id}
          CROSS JOIN q
          CROSS JOIN LATERAL (SELECT ${vector} AS doc) v
          WHERE ${where ?? sql`true`} AND v.doc @@ q.query
          ORDER BY rank DESC, ${m.name}, ${m.id}
          LIMIT ${limit}
        )
        SELECT h.id, NULL::text AS kind, NULL::text AS title, h.name AS "medicationName", h.ingredients,
          NULL::text AS "occurredAt", h.status,
          h.rank::float8 AS rank, h.rank::text AS "rankText",
          ts_headline('english', CASE WHEN btrim(h.body_text) <> '' THEN h.body_text ELSE h.title_text END,
            q.query, ${HEADLINE_OPTIONS}) AS snippet
        FROM h CROSS JOIN q
        ORDER BY h.rank DESC, h.name, h.id`),
    "searchService:query",
  );
  return isError(res) ? res : res.rows.map((row) => toHit("medication", row));
};

// ---------------------------------------------------------------------------
// The service
// ---------------------------------------------------------------------------

/**
 * Search one care group. An empty search (no words, or only exclusions)
 * matches nothing. Entries come best match first (then newest), keyset-paged
 * through `nextCursor`; providers and medications come best match first, up
 * to `limit` each, with the first page only.
 */
export const search = async (ctx: ServiceContext, options: SearchOptions) => {
  // Visible to the actor, or not found: a non-member learns nothing.
  const group = await careGroupModel.getById(options.groupId, ctx);
  if (isError(group)) return group;
  if (!group) return newError({ code: "searchService:notFound" });

  const cursor = options.cursor ? decodeCursor(options.cursor) : null;
  if (isError(cursor)) return cursor;

  // Null for an empty search: nothing to look for.
  const query = toTsQuery(parseSearch(options.q));
  if (!query) return { ...EMPTY };

  // Documents' text is matched in SQL, so fold in updates still waiting for
  // compaction first: a short typing session never reaches one (B-312).
  const compacted = await compactPending(options.groupId, { tx: ctx.tx });
  if (isError(compacted)) return compacted;

  const limit = Math.min(
    Math.max(Math.trunc(options.limit ?? SEARCH_DEFAULT_LIMIT) || 1, 1),
    SEARCH_MAX_LIMIT,
  );
  const scopes = new Set(options.scopes?.length ? options.scopes : SERVER_SEARCH_ITEM_TYPES);

  const result: SearchResult = { ...EMPTY };
  if (scopes.has("entry")) {
    const entries = await searchEntries(ctx, query, options, limit, cursor);
    if (isError(entries)) return entries;
    Object.assign(result, entries);
  }
  if (cursor) return result;
  if (scopes.has("provider")) {
    const providers = await searchProviders(ctx, query, options.groupId, limit);
    if (isError(providers)) return providers;
    result.providers = providers;
  }
  if (scopes.has("medication")) {
    const medications = await searchMedications(ctx, query, options.groupId, limit);
    if (isError(medications)) return medications;
    result.medications = medications;
  }
  return result;
};

import type { InferInsertModel, InferSelectModel } from "drizzle-orm";

import { date, integer, pgTable, primaryKey, text } from "drizzle-orm/pg-core";

// Views of the public pages, as daily totals: how many times a page was opened
// on a UTC day, in a language, from a source. `source` is `none` (not an
// arrival from outside the site), `unknown` (an arrival with no site named),
// `other` (an arrival past the day's cap on hosts) or the sending site's host
// name. Totals only: never an address, a browser, an id, a time of day or a
// full referrer, so no row says who visited. Written and read by
// pageCountService; kept with no end date; the system's only, never synced.
export const pageViewCountSchema = pgTable(
  "page_view_count",
  {
    day: date("day", { mode: "string" }).notNull(),
    page: text("page").notNull(),
    language: text("language").notNull(),
    source: text("source").notNull(),
    views: integer("views").notNull(),
  },
  (t) => [primaryKey({ columns: [t.day, t.page, t.language, t.source] })],
);

export type PageViewCountSchema = typeof pageViewCountSchema;
export type PageViewCount = InferSelectModel<PageViewCountSchema>;
export type PageViewCountInsert = InferInsertModel<PageViewCountSchema>;

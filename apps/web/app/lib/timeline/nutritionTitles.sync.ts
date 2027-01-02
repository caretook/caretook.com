import type { FoodName } from "@caretook/data/domain";
import type { NutritionDetails, Portion } from "@caretook/data/schema";
import type { Computed } from "../sync/deviceRow";
import type { LocalQuery } from "./timeline.sync";

import { useMemo } from "react";
import { useLiveQuery } from "../sync/index";
import { foldName } from "./timelineFilterQuery.sync";

// The foods and drinks the group has logged before: what the nutrition
// sheet's What suggests, read from the local copy, so it works offline.

/** How many foods, and how many drinks, are suggested. */
const LIMIT = 100;

type Item = NutritionDetails["item"];

export type NutritionTitle = {
  /** As last spelled. */
  title: string;
  /** The last entry's number that can be reused: a food's kcal, a drink's mL. */
  amount: number | null;
  /** The portion a food's `amount` was eaten at. */
  portion: Exclude<Portion, "none"> | null;
};

/** One spelling of a title: how often it was logged, and its newest entry's number and time. */
type TitleRow = Computed<{
  item: Item;
  title: string;
  logged: number;
  newest_at: string;
  amount: number | null;
  portion: NutritionTitle["portion"];
  amount_at: string | null;
}>;

/**
 * Every spelling of the live foods' and drinks' titles, most-logged first.
 * The number is the newest entry's that can give one: a food eaten at None
 * says nothing about the plate, and one without calories has none.
 */
export const nutritionTitlesQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT item, title, COUNT(*) AS logged, MAX(occurred_at) AS newest_at,
          MAX(CASE WHEN nth = 1 THEN amount END) AS amount,
          MAX(CASE WHEN nth = 1 AND amount IS NOT NULL THEN portion END) AS portion,
          MAX(CASE WHEN nth = 1 AND amount IS NOT NULL THEN occurred_at END) AS amount_at
        FROM (
          SELECT *, ROW_NUMBER() OVER (
            PARTITION BY item, title ORDER BY amount IS NULL, occurred_at DESC, id DESC
          ) AS nth
          FROM (
            SELECT id, occurred_at, TRIM(title) AS title,
              json_extract(details, '$.item') AS item,
              json_extract(details, '$.portion') AS portion,
              CASE
                WHEN json_extract(details, '$.item') = 'drink' THEN json_extract(details, '$.volume')
                WHEN json_extract(details, '$.portion') <> 'none' THEN json_extract(details, '$.energy')
              END AS amount
            FROM timeline_entry
            WHERE group_id = ? AND kind = 'nutrition' AND deleted_at IS NULL AND TRIM(title) <> ''
          )
        )
        GROUP BY item, title
        ORDER BY logged DESC, newest_at DESC`,
  params: [groupId],
});

/** An item's titles, spellings that differ only in case as one (SQLite folds ASCII letters only). */
const toTitles = (rows: readonly TitleRow[], item: Item): NutritionTitle[] => {
  const byName = new Map<string, TitleRow>();
  for (const row of rows) {
    if (row.item !== item) continue;
    const key = foldName(row.title);
    const have = byName.get(key);
    if (!have) {
      byName.set(key, row);
      continue;
    }
    const numbered = (row.amount_at ?? "") > (have.amount_at ?? "") ? row : have;
    byName.set(key, {
      ...(row.newest_at > have.newest_at ? row : have),
      logged: have.logged + row.logged,
      amount: numbered.amount,
      portion: numbered.portion,
      amount_at: numbered.amount_at,
    });
  }
  return [...byName.values()]
    .sort((a, b) => b.logged - a.logged || (a.newest_at < b.newest_at ? 1 : -1))
    .slice(0, LIMIT)
    .map(({ title, amount, portion }) => ({ title, amount, portion }));
};

// One array for every render: `useLiveQuery` treats a new `initial` as new loader data.
const NO_ROWS: TitleRow[] = [];

/** The group's past foods and drinks, live, most-logged first. */
export function useNutritionTitles(groupId: string): Record<Item, NutritionTitle[]> {
  const query = nutritionTitlesQuery(groupId);
  const rows = useLiveQuery<TitleRow>(query.sql, query.params, NO_ROWS);
  return useMemo(() => ({ food: toTitles(rows, "food"), drink: toTitles(rows, "drink") }), [rows]);
}

/** Words as they are looked up: a letter typed without its accent is the same letter. */
const plainly = (text: string) => foldName(text).normalize("NFD").replace(/\p{M}/gu, "");

/** The listed foods' other names that have a word beginning as `typed` does, which a person may know the food by ("maní"). */
const otherNames = (listed: readonly FoodName[], item: Item, typed: string) => {
  const sought = plainly(typed);
  if (sought.length < 2) return [];
  return listed.flatMap(({ item: of, also = [] }) =>
    of === item
      ? also
          .filter((name) => ` ${plainly(name)}`.includes(` ${sought}`))
          .map((name) => name.charAt(0).toLocaleUpperCase() + name.slice(1))
      : [],
  );
};

/**
 * What a name's box suggests while it holds `typed`: what the group has logged first, then the plain ones, then
 * other names of those that `typed` begins; a name both have once, as the group's.
 */
export const suggestedTitles = (
  titles: readonly NutritionTitle[],
  listed: readonly FoodName[],
  item: Item,
  typed: string,
): string[] => {
  const plain = [
    ...listed.flatMap(({ name, item: of }) => (of === item ? [name] : [])),
    ...otherNames(listed, item, typed),
  ];
  return [
    ...titles.map(({ title }) => title),
    ...[...new Set(plain)].filter((name) => !titleTyped(titles, name)),
  ];
};

/** The past title a typed text is, case and outer spaces aside. */
export const titleTyped = (titles: readonly NutritionTitle[], text: string) => {
  const name = foldName(text);
  return titles.find((t) => foldName(t.title) === name);
};

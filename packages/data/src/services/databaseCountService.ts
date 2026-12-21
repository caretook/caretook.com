import type { DatabaseCountKind } from "../db/schema";
import type { UsageReportDays } from "../domain/admin";
import type { AppError } from "../errors";
import type { ServiceContext } from "./types";

import { and, count, countDistinct, desc, eq, gte, inArray, lt, max, sql } from "drizzle-orm";
import { dbMayFail, txOrDb } from "../db";
import {
  careGroupSchema,
  DATABASE_COUNT_ENTRY_KINDS,
  DATABASE_COUNT_KINDS,
  medicationSchema,
  providerSchema,
  recipientDocumentSchema,
  sessionSchema,
  timelineEntrySchema,
  todoSchema,
  userSchema,
} from "../db/schema";
import { DAY_MS } from "../domain/core/time";
import { isError } from "../errors";
import { logSkip } from "../logging";
import { staffRefusal } from "./staffAccess";

// The database counts staff read on /admin/usage (`usage.read`): accounts
// made and signed in, and each group's items added, over the last 7, 30 or
// 90 UTC days, read from the tables themselves (no device records anything).
// Counts only (`count(*)`), and a group by its name: never an item's words.
// One grouped query per table, not one per group. Not a model service: it
// reads every group, as the system would. A listing, so no audit entry.
//
// A sign-in is a session row's creation: signing out or a session's expiry
// deletes the row, so an account whose every session has gone shows none
// (as on a group's Members page).

/** The report lists at most this many groups, those that added the most. */
export const DATABASE_COUNT_GROUPS_MAX = 200;

/** The report lists at most this many accounts, the latest signed in first. */
export const DATABASE_COUNT_ACCOUNTS_MAX = 500;

export type DatabaseCounts = {
  /** Accounts made in the period. */
  accountsMade: number;
  /** Accounts with a sign-in in the period. */
  accountsSignedIn: number;
  /** Groups made in the period. */
  groupsMade: number;
  /** Groups that added anything in the period, most first: name and counts only. */
  groups: { id: string; name: string; total: number; items: Record<DatabaseCountKind, number> }[];
  /** Every account (all time, not the period), the latest signed in first; never signed in last. */
  accounts: {
    id: string;
    name: string | null;
    email: string;
    createdAt: string;
    lastSignInAt: string | null;
  }[];
};

const noItems = (): Record<DatabaseCountKind, number> =>
  Object.fromEntries(DATABASE_COUNT_KINDS.map((kind) => [kind, 0])) as Record<DatabaseCountKind, number>;

/**
 * The counts for the `days` UTC days ending with `now`'s day, today
 * included. Staff with `usage.read` (or the system) only.
 */
export const summary = async (
  ctx: ServiceContext,
  { days, now = Date.now() }: { days: UsageReportDays; now?: number },
): Promise<DatabaseCounts | AppError> => {
  const refused = staffRefusal(ctx, "usage.read");
  if (refused) return refused;

  const end = Math.floor(now / DAY_MS) * DAY_MS + DAY_MS;
  const start = end - days * DAY_MS;
  const [from, to] = [new Date(start).toISOString(), new Date(end).toISOString()];
  const db = txOrDb(ctx.tx);

  /** Items of one list table added in the period, per group. */
  const perGroup = (
    table:
      typeof todoSchema | typeof medicationSchema | typeof providerSchema | typeof recipientDocumentSchema,
  ) =>
    db
      .select({ groupId: table.groupId, n: count() })
      .from(table)
      .where(and(gte(table.createdAt, from), lt(table.createdAt, to)))
      .groupBy(table.groupId);

  const lastSignIn = db
    .select({ userId: sessionSchema.userId, at: max(sessionSchema.createdAt).as("at") })
    .from(sessionSchema)
    .groupBy(sessionSchema.userId)
    .as("last_sign_in");
  // The lasting date (B-3124: signing out and the sweep delete sessions), or a newer session's.
  const lastSignInAt = sql<string | Date | null>`greatest(${userSchema.lastSignInAt}, ${lastSignIn.at})`;

  const res = await dbMayFail(
    () =>
      Promise.all([
        db
          .select({ n: count() })
          .from(userSchema)
          .where(and(gte(userSchema.createdAt, from), lt(userSchema.createdAt, to))),
        db
          .select({ n: countDistinct(sessionSchema.userId) })
          .from(sessionSchema)
          .where(
            and(gte(sessionSchema.createdAt, new Date(start)), lt(sessionSchema.createdAt, new Date(end))),
          ),
        db
          .select({ n: count() })
          .from(careGroupSchema)
          .where(and(gte(careGroupSchema.createdAt, from), lt(careGroupSchema.createdAt, to))),
        db
          .select({ groupId: timelineEntrySchema.groupId, kind: timelineEntrySchema.kind, n: count() })
          .from(timelineEntrySchema)
          .where(
            and(
              gte(timelineEntrySchema.createdAt, from),
              lt(timelineEntrySchema.createdAt, to),
              inArray(timelineEntrySchema.kind, [...DATABASE_COUNT_ENTRY_KINDS]),
            ),
          )
          .groupBy(timelineEntrySchema.groupId, timelineEntrySchema.kind),
        perGroup(todoSchema),
        perGroup(medicationSchema),
        perGroup(providerSchema),
        perGroup(recipientDocumentSchema),
        db
          .select({
            id: userSchema.id,
            name: userSchema.name,
            email: userSchema.email,
            createdAt: userSchema.createdAt,
            lastSignInAt: lastSignInAt,
          })
          .from(userSchema)
          .leftJoin(lastSignIn, eq(lastSignIn.userId, userSchema.id))
          .orderBy(sql`${lastSignInAt} desc nulls last`, desc(userSchema.createdAt), userSchema.id)
          .limit(DATABASE_COUNT_ACCOUNTS_MAX),
      ]),
    "databaseCountService:summary",
  );
  if (isError(res)) return res;
  const [[made], [signedIn], [groupsMade], entries, todos, medications, providers, documents, accounts] = res;

  const counted = new Map<string, Record<DatabaseCountKind, number>>();
  const add = (groupId: string, kind: DatabaseCountKind, n: number) => {
    const items = counted.get(groupId) ?? noItems();
    items[kind] += n;
    counted.set(groupId, items);
  };
  for (const row of entries) add(row.groupId, row.kind as DatabaseCountKind, row.n);
  for (const [kind, rows] of [
    ["todo", todos],
    ["medication", medications],
    ["provider", providers],
    ["document", documents],
  ] as const) {
    for (const row of rows) add(row.groupId, kind, row.n);
  }

  const busiest = [...counted]
    .map(([id, items]) => ({ id, items, total: Object.values(items).reduce((a, b) => a + b, 0) }))
    .sort((a, b) => b.total - a.total || a.id.localeCompare(b.id))
    .slice(0, DATABASE_COUNT_GROUPS_MAX);

  const names = busiest.length
    ? await dbMayFail(
        () =>
          db
            .select({ id: careGroupSchema.id, name: careGroupSchema.name })
            .from(careGroupSchema)
            .where(
              inArray(
                careGroupSchema.id,
                busiest.map((g) => g.id),
              ),
            ),
        "databaseCountService:summary",
      )
    : [];
  if (isError(names)) return names;
  const nameOf = new Map(names.map((g) => [g.id, g.name]));
  // A counted group with no row (deleted between the two reads) shows a blank name; say so in the log.
  for (const g of busiest)
    if (!nameOf.has(g.id)) logSkip("databaseCountService: a counted group has no name", { groupId: g.id });

  return {
    accountsMade: made?.n ?? 0,
    accountsSignedIn: signedIn?.n ?? 0,
    groupsMade: groupsMade?.n ?? 0,
    groups: busiest.map((g) => ({ ...g, name: nameOf.get(g.id) ?? "" })),
    accounts: accounts.map((a) => ({
      ...a,
      createdAt: new Date(a.createdAt).toISOString(),
      lastSignInAt: a.lastSignInAt ? new Date(a.lastSignInAt).toISOString() : null,
    })),
  };
};

// The inbox key: one string per real inbox, so aliases of one address
// (`+tags`, Gmail's dots, googlemail.com) count as one account. Pure and
// client-safe. `user.email_key` is a generated column built from
// EMAIL_KEY_SQL, which states the same rules in SQL; emailKey.int.test.ts
// pins the two together, so change them together.

import type { SQL, SQLWrapper } from "drizzle-orm";

import { sql } from "drizzle-orm";
import { text } from "drizzle-orm/pg-core";

import { trimEndChars, trimStartChars } from "../../../domain/core/trimChars";

/** The whitespace trimmed from both ends (space, tab, newline, return), the same in JS and SQL. */
const TRIMMED_SQL = "E' \\t\\n\\r'";
const TRIMMED = " \t\n\r";

const GMAIL = "gmail.com";
const GOOGLEMAIL = "googlemail.com";

/**
 * The inbox an address delivers to: trimmed and lower-cased; split at the
 * last `@`; the local part loses everything from its first `+`;
 * googlemail.com becomes gmail.com, and a gmail.com local part loses its
 * dots. An address with no `@` keys as itself, trimmed and lower-cased.
 */
export const emailKey = (email: string): string => {
  const address = trimEndChars(trimStartChars(email, TRIMMED), TRIMMED).toLowerCase();
  const at = address.lastIndexOf("@");
  if (at < 0) return address;
  const domain = address.slice(at + 1);
  const local = address.slice(0, at).split("+")[0] ?? "";
  if (domain === GMAIL || domain === GOOGLEMAIL) return `${local.replaceAll(".", "")}@${GMAIL}`;
  return `${local}@${domain}`;
};

/** The domain of an address's inbox key (empty for an address with no `@`). */
export const emailDomain = (email: string): string => {
  const key = emailKey(email);
  const at = key.lastIndexOf("@");
  return at < 0 ? "" : key.slice(at + 1);
};

/**
 * `emailKey` as a SQL expression over `column`, for the generated
 * `user.email_key` column. Built only of immutable functions (`lower`,
 * `btrim`, `position`, `split_part`, `regexp_replace`, `replace`), as a
 * stored generated column requires.
 */
export const EMAIL_KEY_SQL = (column: SQLWrapper): SQL => {
  const address = sql`lower(btrim(${column}, ${sql.raw(TRIMMED_SQL)}))`;
  // Greedy `.*` reaches the last `@`.
  const domain = sql`regexp_replace(${address}, '^.*@', '')`;
  const local = sql`split_part(regexp_replace(${address}, '@[^@]*$', ''), '+', 1)`;
  const isGmail = sql`${domain} IN ('${sql.raw(GMAIL)}', '${sql.raw(GOOGLEMAIL)}')`;
  return sql`CASE WHEN position('@' IN ${address}) = 0 THEN ${address} WHEN ${isGmail} THEN replace(${local}, '.', '') || '@${sql.raw(GMAIL)}' ELSE ${local} || '@' || ${domain} END`;
};

/**
 * The generated `email_key` column over the address column `email` gives
 * (a getter, as the table refers to itself). Postgres computes and stores
 * it; Drizzle never writes it.
 */
export const emailKeyColumn = (email: () => SQLWrapper) =>
  text("email_key")
    .notNull()
    .generatedAlwaysAs((): SQL => EMAIL_KEY_SQL(email()));

// `pnpm db:access` and `pnpm db:roles`: the command line and
// the connection they use, parsed. Pure, so they're unit-tested; the
// scripts in packages/data/scripts run them. A grant's reason and case id are
// checked by the same two functions here and in dbAccessService.

import { STAFF_REASON_MAX } from "../db/schema/admin/staffRules";

export const DB_ACCESS_USAGE = `Usage:
  pnpm db:access grant <email> --hours N --reason "why" --case "id"   (N is 1–24)
  pnpm db:access revoke <email> [--reason "why"]
  pnpm db:access list`;

export type DbAccessArgs =
  | { command: "grant"; email: string; hours: number; reason: string; caseId: string }
  | { command: "revoke"; email: string; reason?: string }
  | { command: "list" }
  | { error: string };

/** The longest case id a grant can name. */
export const CASE_ID_MAX = 100;

/** Control and format characters (invisible or reordering), lone surrogates, and line and paragraph breaks. */
const UNPRINTABLE = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u;

/** A grant's reason, trimmed, or null when it's missing, blank or over the limit. */
export const grantReason = (value: string | undefined) => {
  const reason = value?.trim() ?? "";
  return reason && reason.length <= STAFF_REASON_MAX ? reason : null;
};

/** A grant's case id, trimmed, or null when it's missing, blank, over the limit or not one plain line. */
export const grantCaseId = (value: string | undefined) => {
  const caseId = value?.trim() ?? "";
  return caseId && caseId.length <= CASE_ID_MAX && !UNPRINTABLE.test(caseId) ? caseId : null;
};

/** `argv` without node and the script. */
export const parseDbAccessArgs = (argv: readonly string[]): DbAccessArgs => {
  const args = argv.filter((a) => a !== "--");
  const [command, ...rest] = args;
  if (command !== "grant" && command !== "revoke" && command !== "list")
    return { error: command ? "Unknown command" : "Give a command" };

  let email: string | undefined;
  let hours: string | undefined;
  let reason: string | undefined;
  let caseId: string | undefined;
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i] ?? "";
    const [flag, inline] = arg.startsWith("--") && arg.includes("=") ? arg.split(/=(.*)/s) : [arg, undefined];
    if (flag === "--hours" || flag === "--reason" || flag === "--case") {
      const value = inline ?? rest[++i];
      if (value === undefined || value === "") return { error: `${flag} needs a value` };
      if (flag === "--hours") hours = value;
      else if (flag === "--reason") reason = value;
      else caseId = value;
    } else if (arg.startsWith("-")) {
      return { error: "Unknown option" };
    } else if (email === undefined && command !== "list") {
      email = arg.trim();
    } else {
      return { error: "Unexpected argument" };
    }
  }

  if (command === "list") {
    if (hours !== undefined || reason !== undefined || caseId !== undefined)
      return { error: "list takes no options" };
    return { command };
  }
  if (!email) return { error: "Give the staff account's email address" };
  const checkedReason = grantReason(reason);
  if (reason !== undefined && checkedReason === null)
    return { error: `--reason is 1–${STAFF_REASON_MAX} characters` };
  if (command === "revoke") {
    if (hours !== undefined) return { error: "revoke takes no --hours" };
    if (caseId !== undefined) return { error: "revoke takes no --case" };
    return { command, email, ...(checkedReason ? { reason: checkedReason } : {}) };
  }
  if (hours === undefined) return { error: "grant needs --hours N (1–24)" };
  if (!/^\d+$/.test(hours) || Number(hours) < 1 || Number(hours) > 24)
    return { error: "--hours must be a whole number from 1 to 24" };
  if (checkedReason === null) return { error: 'grant needs --reason "why"' };
  if (caseId === undefined) return { error: 'grant needs --case "id"' };
  const checkedCaseId = grantCaseId(caseId);
  if (checkedCaseId === null)
    return { error: `--case is 1–${CASE_ID_MAX} characters on one line, with no control characters` };
  return { command, email, hours: Number(hours), reason: checkedReason, caseId: checkedCaseId };
};

/**
 * The connection the role scripts use: MIGRATIONS_DATABASE_URL (they need
 * CREATEROLE and DDL), or in development, with no APP_ENV, DATABASE_URL.
 * A deployed environment (APP_ENV set) without it is refused, so the app
 * role is never tried.
 */
export const migrationsDatabaseUrl = (env: {
  MIGRATIONS_DATABASE_URL?: string;
  DATABASE_URL?: string;
  APP_ENV?: string;
}): { url: string } | { error: string } => {
  if (env.MIGRATIONS_DATABASE_URL) return { url: env.MIGRATIONS_DATABASE_URL };
  if (env.APP_ENV) return { error: `MIGRATIONS_DATABASE_URL is required with APP_ENV=${env.APP_ENV}` };
  if (env.DATABASE_URL) return { url: env.DATABASE_URL };
  return { error: "Set MIGRATIONS_DATABASE_URL (or DATABASE_URL in development)" };
};

/** `url` with another role's credentials: the connection string a grant prints once. */
export const connectionStringFor = (url: string, role: string, password: string) => {
  const out = new URL(url);
  out.username = encodeURIComponent(role);
  out.password = encodeURIComponent(password);
  return out.toString();
};

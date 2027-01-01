// `pnpm review:fill --server <origin> --email <address> [--live <origin>]`: the command line,
// parsed, and the choice of group to fill. Pure, so they're unit-tested;
// scripts/reviewAccount.ts runs them.

export const REVIEW_FILL_USAGE =
  "Usage: REVIEW_ACCOUNT_PASSWORD=<password> pnpm review:fill --server http://localhost:<port> --email <address>\n" +
  "For the live site: --server https://caretook.com --live https://caretook.com --email <address>";

/** The servers it signs in to unasked: those on this Mac. */
const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

/**
 * The one deployed server it signs in to, for the store reviewers' account, and only when `--live` names
 * it too: made-up data goes to no other.
 */
const LIVE_SERVER = "https://caretook.com";

export type ReviewFillArgs = { server: string; email: string } | { error: string };

export const parseReviewFillArgs = (argv: readonly string[]): ReviewFillArgs => {
  const given: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--") continue;
    if (arg !== "--server" && arg !== "--email" && arg !== "--live") return { error: "Unknown argument" };
    const value = argv[++i]?.trim();
    if (!value) return { error: `${arg} needs a value` };
    given[arg.slice(2)] = value;
  }
  const { server, email, live } = given;
  if (!server || !email) return { error: "Give the server and the account's email address" };
  if (!URL.canParse(server)) return { error: "--server must be an address, such as http://localhost:5173" };
  // Letter for letter, so no spelling that only looks like the live site's address gets through.
  if (live !== undefined)
    return live === LIVE_SERVER && server === LIVE_SERVER
      ? { server, email }
      : { error: `--live goes with the live site alone: both it and --server must be ${LIVE_SERVER}` };
  const { hostname, origin, protocol } = new URL(server);
  if (!/^https?:$/.test(protocol) || !LOCAL_HOSTS.includes(hostname))
    return {
      error:
        "Only a server on this Mac (localhost or 127.0.0.1) can be filled with made-up data, or the live site with --live",
    };
  return { server: origin, email };
};

/** What a group holds from the moment it's made: who is in it, their own settings, and the starting lists. */
const NOT_RECORDS = [
  "careGroupMemberSchema",
  "memberContactShareSchema",
  "memberCalendarSettingSchema",
  "medicationPassSchema",
  "symptomTypeSchema",
];

/** A group's part of the exported file (`careGroup.export`), as far as this reads it. */
export type ExportedGroup = { members: unknown[]; tables: Record<string, Record<string, unknown>[]> };

/** The Med times a group holds. */
export const passIdsOf = ({ tables }: ExportedGroup) =>
  (tables.medicationPassSchema ?? []).map((pass) => String(pass.id));

/**
 * Why a group can't be filled, or null: somebody else is in it, or something is recorded.
 * `startingPasses`: the names of the Med times every new group starts with.
 */
export const fillRefusal = (
  { members, tables }: ExportedGroup,
  startingPasses: readonly unknown[],
): string | null => {
  if (members.length !== 1) return "other people are in the account's care group";
  const held = Object.entries(tables).flatMap(([table, rows]) =>
    rows.length > 0 && !NOT_RECORDS.includes(table) ? [table.replace(/Schema$/, "")] : [],
  );
  if (tables.medicationPassSchema?.some((pass) => !startingPasses.includes(pass.name)))
    held.push("medicationPass");
  return held.length ? `the account's care group already holds records (${held.join(", ")})` : null;
};

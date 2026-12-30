// `pnpm admin:remove-passkeys <email> --reason "…"`: the command line, parsed.
// Pure, so it's unit-tested; packages/notifications/scripts/removePasskeys.ts
// runs it. An error never repeats what was typed: it can land in a public log.

export const REMOVE_PASSKEYS_USAGE = 'Usage: pnpm admin:remove-passkeys <email> --reason "why"';

export type RemovePasskeysArgs = { email: string; reason: string } | { error: string };

/** `argv` without node and the script: an email and a reason. */
export const parseRemovePasskeysArgs = (argv: readonly string[]): RemovePasskeysArgs => {
  let email: string | undefined;
  let reason: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === undefined || arg === "--") continue;
    if (arg === "--reason") reason = argv[++i];
    else if (arg.startsWith("--reason=")) reason = arg.slice("--reason=".length);
    else if (arg.startsWith("-")) return { error: "Unknown option" };
    else if (email === undefined) email = arg.trim();
    else return { error: "Unexpected argument (put the reason in quotes)" };
  }
  if (!email) return { error: "Give the account's email address" };
  if (!reason?.trim()) return { error: "--reason needs a value" };
  return { email, reason: reason.trim() };
};

import { isError } from "@caretook/data";
import { run } from "../../data/scripts/run";
import { parseRemovePasskeysArgs, REMOVE_PASSKEYS_USAGE } from "../../data/src/utils/removePasskeysArgs";
import { removeStaffPasskeys } from "../src/removePasskeys";

// pnpm admin:remove-passkeys <email> --reason "…": for a staff member who lost
// their passkey. Run by the Remove passkeys Action; ops/runbook.md says when.

const args = parseRemovePasskeysArgs(process.argv.slice(2));
if ("error" in args) {
  console.error(`${args.error}\n${REMOVE_PASSKEYS_USAGE}`);
  process.exit(1);
}

// The output can land in a public Action log: never the address or the reason.
await run("Remove passkeys", async () => {
  console.log(
    "Takes half a minute, up to three if it keeps finding more: it looks again until nothing is left",
  );
  const res = await removeStaffPasskeys(args);
  if (isError(res)) return res;
  console.log(
    `Removed: ${res.passkeys}. Sessions signed out: ${res.sessions}. Assistants disconnected: ${res.assistants}`,
  );
  const { passkeys, sessions, assistants } = res.late;
  if (passkeys || sessions || assistants)
    console.log(
      `Added meanwhile, and taken off too: passkeys ${passkeys}, sessions ${sessions}, assistants ${assistants}`,
    );
  console.log(
    res.mailed
      ? "The app emails the account within a few minutes"
      : "No email: the account is disabled, or this is the demo. Tell them yourself",
  );
  return res;
});

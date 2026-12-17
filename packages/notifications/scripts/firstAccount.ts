import { isError } from "@caretook/data";
import { run } from "../../data/scripts/run";
import { sendFirstAccountCode } from "../src/firstAccount";

// pnpm admin:first-account: while a database has no staff account, email a
// one-time access code to FIRST_ACCOUNT_EMAIL (read from the environment, never
// an argument). Run by the First account Action; ops/runbook.md says when.

// The output can land in a public Action log: never the address or the code.
await run("First account code", async () => {
  const res = await sendFirstAccountCode();
  if (isError(res)) return res;
  if (res.replaced) console.log("The earlier unused code no longer works");
  console.log("Queued: the app emails it within a few minutes. It works once, for one day");
  return res;
});

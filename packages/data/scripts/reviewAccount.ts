import type { ExportedGroup } from "../src/utils/reviewAccountArgs";

import { reviewGroupOps, REVIEW_RECIPIENT, STARTING_PASSES } from "../src/db/seeds/reviewGroup";
import { SYNC_BATCH_LIMIT } from "../src/domain/sync/writeLimit";
import {
  fillRefusal,
  passIdsOf,
  parseReviewFillArgs,
  REVIEW_FILL_USAGE,
} from "../src/utils/reviewAccountArgs";

// REVIEW_ACCOUNT_PASSWORD=… pnpm review:fill --server http://localhost:<port> --email <address>
//
// Fills the account Apple's reviewer signs in to with a made-up care record
// (src/db/seeds/reviewGroup.ts), over HTTP as the app does: it signs in, takes
// the account's own empty care group or starts one, and uploads the record as
// a phone would. It never touches a database, and only signs in to a server on
// this Mac, or to the live site when --live names it too (ops/app-store.md). It stops at an account in a group with anything
// recorded or anyone else in it, so a second run changes nothing.
//
// The password comes from the environment and is never printed; nor are the
// session's token or an answer's body.

const stop = (message: string): never => {
  console.error(message);
  process.exit(1);
};

const args = parseReviewFillArgs(process.argv.slice(2));
if ("error" in args) stop(`${args.error}\n${REVIEW_FILL_USAGE}`);
const { server, email } = args as Exclude<typeof args, { error: string }>;
const password =
  process.env.REVIEW_ACCOUNT_PASSWORD || stop(`No REVIEW_ACCOUNT_PASSWORD\n${REVIEW_FILL_USAGE}`);

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(`${server}${path}`, {
    method: "POST",
    // A server that sends the password elsewhere is not the one named.
    redirect: "error",
    headers: {
      "content-type": "application/json",
      // A check build refuses a request with no client address; the live site has the real one.
      ...(server.startsWith("http:") ? { "x-forwarded-for": "127.0.0.1" } : {}),
      origin: server,
      ...headers,
    },
    body: JSON.stringify(body),
  }).catch(() => stop(`No answer from ${server}`));

const signedIn = await post("/api/auth/sign-in/email", { email, password });
const token =
  signedIn.headers.get("set-auth-token") ??
  stop(`Couldn't sign in (${signedIn.status}): the address, its password, or two-factor sign-in is on`);

/** One call of the app's API (oRPC's own form: the input and the answer under `json`). */
const call = async <T>(name: string, input?: unknown): Promise<T> => {
  const answer = await post(
    `/rpc/${name.replaceAll(".", "/")}`,
    { json: input },
    { authorization: `Bearer ${token}`, "x-csrf-token": "orpc" },
  );
  const { json } = (await answer.json().catch(() => ({}))) as { json?: T & { code?: string } };
  if (!answer.ok) return stop(`${name} was refused (${answer.status} ${json?.code ?? ""})`);
  return json as T;
};

const me = await call<{ id: string }>("me.get");
const groups = await call<{ id: string }[]>("careGroup.listMine");
if (groups.length > 1) stop("The account is in more than one care group: nothing was written");
const [own] = groups;
const read = async (groupId: string) =>
  (await call<{ groups: ExportedGroup[] }>("careGroup.export", { groupId })).groups[0] ??
  stop("The account's care group can't be read");
if (own) {
  const refusal = fillRefusal(await read(own.id), STARTING_PASSES);
  if (refusal) stop(`Nothing was written: ${refusal}`);
}
const groupId = own?.id ?? (await call<{ groupId: string }>("careGroup.create", REVIEW_RECIPIENT)).groupId;
const recipient =
  (await call<{ id: string } | null>("careGroup.recipient", { groupId })) ??
  stop("The care group has nobody to care for");

const ops = reviewGroupOps(Date.now(), {
  groupId,
  recipientId: recipient.id,
  userId: me.id,
  startingPassIds: passIdsOf(await read(groupId)),
});
for (let from = 0; from < ops.length; from += SYNC_BATCH_LIMIT) {
  const batch = ops.slice(from, from + SYNC_BATCH_LIMIT);
  const { results } = await call<{ results: { status: string; code?: string }[] }>("sync.upload", {
    ops: batch,
  });
  const refused = batch.findIndex((_, i) => results[i]?.status !== "applied");
  if (refused >= 0)
    stop(
      `Stopped part way, at change ${from + refused + 1} of ${ops.length}: ${batch[refused]!.table} ` +
        `(${results[refused]?.code ?? "no answer"}). Delete the care group in the app before trying again.`,
    );
}
console.log(`Filled ${own ? "the account's own care group" : "a new care group"}: ${ops.length} changes`);

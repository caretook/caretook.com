import type { Tx } from "@caretook/data";
import type { BetterAuthOptions } from "better-auth";

import { AsyncLocalStorage } from "node:async_hooks";
import { PASSKEY_ERROR_CODES } from "@better-auth/passkey";
import { getDb, passkeySchema, sessionSchema, userSchema } from "@caretook/data";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { and, eq } from "drizzle-orm";
import { noSession } from "./disabled";

// Better Auth looks at a passkey or a session first and writes last, so one
// taken off in between (staff taking a lost passkey off, or signing an account
// out everywhere: signOutEverywhere in @caretook/data) would leave a new one
// behind. Its database adapter, for the writes that rest on another row, looks
// again in the write's own transaction, with the account's row locked: a
// removal that holds the row is waited for, and one that comes after finds what
// was written. A refused write never shows to anyone.
//
// The hooks say what the next write rests on (`restsOn`), and the adapter
// reads it: both within one request's store, since the adapter isn't told
// whose request it serves. A call past `handler` (a test's `auth.api`) has none.

/** The row a write rests on: a session of the account, by its token, or a passkey, by its credential. */
type Ground = { userId: string } & ({ session: string } | { passkey: string });

type RequestStore = { path: string; ground?: Ground };

const requests = new AsyncLocalStorage<RequestStore>();

const CHANGE_PASSWORD = "/change-password";

/** Better Auth's handler, each request with a store of its own. */
export const withRequestStore =
  (handler: (request: Request) => Promise<Response>) =>
  (request: Request): Promise<Response> =>
    requests.run({ path: "" }, () => handler(request));

/** Which endpoint this request reached (auth.ts's before hook). */
export const requestReached = (path: string) => {
  const store = requests.getStore();
  if (store) store.path = path;
};

/** The write that comes next rests on this row; null: on none. */
export const restsOn = (ground: Ground | null) => {
  const store = requests.getStore();
  if (store) store.ground = ground ?? undefined;
};

/** What this write rests on, once: a later write in the request says so itself. */
const takeGround = (model: string) => {
  const store = requests.getStore();
  if (!store || (model !== "session" && model !== "passkey")) return undefined;
  const { ground } = store;
  store.ground = undefined;
  return ground;
};

/** Waits for whoever is changing the account, and keeps the next one out until `tx` ends. */
const lockAccount = (tx: Tx, userId: string) =>
  tx.select({ id: userSchema.id }).from(userSchema).where(eq(userSchema.id, userId)).for("share");

/** Whether the row is still there. Call with the account locked. */
const stands = async (tx: Tx, ground: Ground) => {
  const rows =
    "session" in ground
      ? await tx
          .select({ id: sessionSchema.id })
          .from(sessionSchema)
          .where(and(eq(sessionSchema.token, ground.session), eq(sessionSchema.userId, ground.userId)))
      : await tx
          .select({ id: passkeySchema.id })
          .from(passkeySchema)
          .where(
            and(eq(passkeySchema.credentialID, ground.passkey), eq(passkeySchema.userId, ground.userId)),
          );
  return rows.length > 0;
};

/** The answer a request gets that came after the removal. */
const refusal = (ground: Ground) =>
  "session" in ground ? noSession() : APIError.from("UNAUTHORIZED", PASSKEY_ERROR_CODES.PASSKEY_NOT_FOUND);

/** `drizzleAdapter` over our database, with the writes above guarded. */
export const guardedDatabase =
  (config: Parameters<typeof drizzleAdapter>[1]) => (options: BetterAuthOptions) => {
    const adapter = drizzleAdapter(getDb(), config)(options);
    const within = (tx: Tx) => drizzleAdapter(tx, config)(options);

    const create = adapter.create;
    adapter.create = async (input: Parameters<typeof create>[0]) => {
      const ground = takeGround(input.model);
      if (!ground) return create(input);
      return getDb().transaction(async (tx) => {
        await lockAccount(tx, ground.userId);
        if (!(await stands(tx, ground))) throw refusal(ground);
        return within(tx).create(input);
      });
    };

    // A password change ends every session, its own too, and then makes a new
    // one: a transaction from the first to the last, in which its own must have
    // been there to end. Better Auth's other multi-step writes stay as they were.
    const transaction = adapter.transaction;
    adapter.transaction = (async (work: Parameters<typeof transaction>[0]) => {
      if (requests.getStore()?.path !== CHANGE_PASSWORD) return transaction(work);
      return getDb().transaction(async (tx) => {
        const inside = within(tx);
        const ended = new Set<string>();
        const deleteMany = inside.deleteMany;
        inside.deleteMany = async (input) => {
          const userId = input.where.find(({ field }) => field === "userId")?.value;
          if (input.model === "session" && typeof userId === "string") {
            await lockAccount(tx, userId);
            const rows = await tx
              .select({ token: sessionSchema.token })
              .from(sessionSchema)
              .where(eq(sessionSchema.userId, userId));
            for (const { token } of rows) ended.add(token);
          }
          return deleteMany(input);
        };
        const createInside = inside.create;
        inside.create = async (input: Parameters<typeof createInside>[0]) => {
          const ground = takeGround(input.model);
          if (ground && "session" in ground && !ended.has(ground.session)) throw refusal(ground);
          return createInside(input);
        };
        return work(inside);
      });
    }) as typeof transaction;
    return adapter;
  };

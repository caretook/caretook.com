import type { HookContext } from "./twoFactorGate";

import { getSupportEmail, inBackground, notify } from "@caretook/notifications";
import { isAPIError } from "better-auth/api";
import { isDisabledUser } from "./disabled";
import { keyFor, logFailure } from "./emails";

/** The longest name the email takes: past it, notify refuses the data and the notice would be lost. */
const NAME_MAX = 100;

const isOn = (user: object) => "twoFactorEnabled" in user && user.twoFactorEnabled === true;

/**
 * Which way this request just changed two-factor, or null. Read from the two
 * sessions the endpoint leaves on the context, the request's and the new one:
 * - on: the code that confirms setup. The request's user had it off, the new
 *   session's has it on, and the ids differ: a live read past the refresh age
 *   sets the request's own session as the new one, so typing a code while
 *   it's already on has both too. A sign-in's code has no request session.
 * - off: the request's user had it on (the endpoint also succeeds when it's
 *   already off). It reads the live session, never the cookie cache's copy.
 */
const changeOf = ({ path, context: { session, newSession } }: HookContext) => {
  if (!session || !newSession) return null;
  const wasOn = isOn(session.user);
  if (path === "/two-factor/verify-totp") {
    return !wasOn && isOn(newSession.user) && newSession.session.id !== session.session.id ? "on" : null;
  }
  if (path === "/two-factor/disable") return wasOn ? "off" : null;
  return null;
};

/**
 * After every endpoint (auth.ts's after hook): when the account's owner has
 * just turned two-factor on or off, its address hears of it, in the
 * background, unless the account is disabled. Never changes the answer: a
 * failure is logged. A refused answer is no change, though it can carry a
 * refreshed session. Everything is read off the context first: it's mutable,
 * and the work runs after the answer. Keyed on the new session's id, which
 * each change makes one of, so a later change never repeats a key.
 */
export const twoFactorNotice = (ctx: HookContext) => {
  if (isAPIError(ctx.context.returned)) return;
  const change = changeOf(ctx);
  const created = ctx.context.newSession;
  if (!change || !created) return;
  // The column is nullable, though Better Auth types it as a string.
  const { id, email, name }: { id: string; email: string; name: string | null } = created.user;
  const idempotencyKey = keyFor("twoFactorChanged", created.session.id);
  inBackground(async () => {
    if (await isDisabledUser(id)) return;
    logFailure("twoFactorChanged")(
      await notify("twoFactorChanged", {
        to: email,
        data: {
          name: name?.trim().slice(0, NAME_MAX),
          change,
          supportEmail: getSupportEmail(),
        },
        idempotencyKey,
      }),
    );
  });
};

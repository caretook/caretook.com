import type { Route } from "./+types/route";

import { passkeyAskOnly, passwordAloneSignsIn } from "@caretook/data/domain";
import { auth } from "@caretook/data/i18n";
import { useEffect } from "react";
import { Form, redirect, useNavigation } from "react-router";
import { Button } from "~/components/ui/plain";
import { appUrls } from "~/lib/app-shell/appUrls";
import { authClient } from "~/lib/auth/auth-client";
import { type AuthError, passkeyFailureKey, requestFailureKey, unreached } from "~/lib/auth/authMessages";
import { platformPasskeySupported } from "~/lib/auth/passkeyDevice";
import { dropPasskeySignIn, passkeyUsable, signInWithPasskey } from "~/lib/auth/signInWithPasskey";
import { NETWORK_ANSWER_MS, withTimeout } from "~/lib/auth/sessionRules";
import { useSubmitOnce } from "~/lib/auth/useSubmitOnce";
import { whoseSession } from "~/lib/auth/whoseSession";
import { formString } from "~/lib/core/form";
import { safeRedirect } from "~/lib/core/redirect";
import { rpc } from "~/lib/core/rpc";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { AuthCard, ErrorMessage } from "../AuthCard";

// `/passkey-offer?next=`: after every sign-in without a passkey (a password,
// an emailed code or link, the two-factor step, an access code's or an
// invite's sign-up), on the way to `next` (B-3117). Shared by web + native,
// client-only. The server says whether the account has a passkey:
//
// - it has one: the ask. Sign in with it now, each time, or Not now.
// - it has none: the offer to set one up on this device, or Not now. Not with
//   `?ask=1` (the demo's returning visitors), nor in the native build, nor
//   where the device can't make a passkey of its own.
//
// It goes straight on, showing nothing, when nobody is signed in (`next` then
// asks), when this session is a passkey's already, where the device can't use
// a passkey, and when the server doesn't answer: neither is worth being stuck.

export const meta = ({ loaderData }: Route.MetaArgs) => [
  { title: textOf(auth)(loaderData?.show === "ask" ? "passkeyOffer.askTitle" : "passkeyOffer.title") },
  { name: "robots", content: "noindex" },
];

/** `next` is /admin or under it, which asks for the passkey again at once. */
const isAdmin = (next: string) => /^\/admin(?:[/?#]|$)/i.test(next);

// No `import.meta.env` in clientLoader: React Router's route-chunk split then
// emits an empty clientLoader chunk, and a client-side hop here never ends.
// The native checks are passkeyUsable's and platformPasskeySupported's.
export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const params = new URL(request.url).searchParams;
  const next = safeRedirect(params.get("next"));
  const { data, error } = await authClient.getSession().catch(unreached);
  if (error) console.warn("Couldn't check who is signed in, so no passkey page", error);
  const userId = data?.user.id;
  // The server adds the flag to its sessions; the client's type doesn't know it.
  const session = data?.session as { signedInWithPasskey?: boolean } | undefined;
  if (!userId || session?.signedInWithPasskey === true) throw redirect(next);
  const passkeys = await authClient.passkey.listUserPasskeys().catch(unreached);
  if (passkeys.error || !passkeys.data) {
    console.warn("Couldn't ask for the account's passkeys, so no passkey page", passkeys.error);
    throw redirect(next);
  }
  if (passkeys.data.length > 0) {
    if (!(await passkeyUsable())) throw redirect(next);
    return { show: "ask" as const, userId, next, notNow: isAdmin(next) ? appUrls.home() : next, line: null };
  }
  if (passkeyAskOnly(params) || !(await platformPasskeySupported())) throw redirect(next);
  // What a passkey changes, by the server's word for staff. With two-factor on, the password alone
  // doesn't sign in now either: nothing to say.
  const { twoFactorEnabled } = data.user as { twoFactorEnabled?: boolean | null };
  const rule = rpc.me.signInRule(undefined, { context: { forUser: userId } }).then(
    ({ passkeyOnly }) =>
      passkeyOnly
        ? ("passkeyOffer.onlyPasskey" as const)
        : passwordAloneSignsIn({ twoFactorEnabled })
          ? ("passkeyOffer.stopsPassword" as const)
          : null,
    (error: unknown) => {
      console.warn("Couldn't ask what signs the account in, so the offer says nothing of it", error);
      return null;
    },
  );
  // Not known, or not in time: the offer stands without its line.
  const line = await withTimeout(rule, NETWORK_ANSWER_MS, () => {
    console.warn("No answer in time on what signs the account in, so the offer says nothing of it");
    return null;
  });
  return { show: "setUp" as const, userId, next, notNow: next, line };
}

/** What went wrong, by its key: the words follow the language. */
type Failure =
  | "messages.offline"
  | "messages.tooManyTries"
  | "messages.failed"
  | "passkeyOffer.cancelled"
  | "passkeyOffer.askCancelled"
  | "nativePasskey.refused";
type ActionData = { error?: Failure };

/** A failure of the request itself, or that something went wrong. */
const requestFailed = (key: string | null | undefined): Failure =>
  key === "offline" || key === "tooManyTries" ? `messages.${key}` : "messages.failed";

/** Uses the account's passkey: on to `next`, or why not. `signal`: the action's, which Not now aborts. */
async function signInWithTheirs(next: string, userId: string, signal: AbortSignal): Promise<ActionData> {
  const signedIn = await signInWithPasskey(next, { userId, signal });
  if (signedIn.ok) throw redirect(signedIn.redirectTo);
  if (signedIn.cancelled || signedIn.error === "passkeyCancelled")
    return { error: "passkeyOffer.askCancelled" };
  if (signedIn.refused) return { error: "nativePasskey.refused" };
  // An Android phone left for its browser: the page stays as it is.
  if (!signedIn.error) return {};
  return { error: requestFailed(signedIn.error) };
}

/** Makes a passkey on this device: on to `next`, or why not. */
async function setUpPasskey(next: string): Promise<ActionData> {
  const result = await authClient.passkey.addPasskey().catch(unreached);
  const error: AuthError = result.error;
  // This device holds one already: nothing to set up.
  if (!error || error.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") throw redirect(next);
  return {
    error:
      passkeyFailureKey(error) === "passkeyCancelled"
        ? "passkeyOffer.cancelled"
        : requestFailed(requestFailureKey(error)),
  };
}

export async function clientAction({ request }: Route.ClientActionArgs): Promise<ActionData> {
  const form = await request.formData();
  const next = safeRedirect(formString(form, "next"));
  const userId = formString(form, "userId");
  // The passkey is the session's account's: only the one the page was
  // shown to. Someone else signed in since (another tab): the page asks again
  // for them; nobody: on to `next`, which asks who.
  const session = await whoseSession(userId);
  if (session === "another") throw redirect(request.url);
  if (session === "nobody") throw redirect(next);
  if (session === "unknown") return { error: "messages.offline" };
  return formString(form, "intent") === "use"
    ? signInWithTheirs(next, userId, request.signal)
    : setUpPasskey(next);
}

/** Each state's words and what its button does. */
const STATES = {
  ask: {
    intent: "use",
    heading: "passkeyOffer.askHeading",
    intro: "passkeyOffer.ask",
    button: "signIn.passkey",
    busy: "signIn.submitting",
  },
  setUp: {
    intent: "set-up",
    heading: "passkeyOffer.heading",
    intro: "passkeyOffer.intro",
    button: "passkeyOffer.setUp",
    busy: "passkeyOffer.settingUp",
  },
} as const;

export default function PasskeyOffer({ loaderData, actionData }: Route.ComponentProps) {
  const { show, userId, next, notNow, line } = loaderData;
  const words = STATES[show];
  const t = useText(auth);
  const submitOnce = useSubmitOnce();
  const busy = useNavigation().state !== "idle";
  // Gone on another way (Not now): a sign-in left open in the phone's browser is dropped.
  useEffect(() => () => void dropPasskeySignIn(), []);
  return (
    <AuthCard title={t(words.heading)}>
      <Form method="post" onSubmit={submitOnce} className="space-y-3" data-passkey-offer={show}>
        <input type="hidden" name="intent" value={words.intent} />
        <input type="hidden" name="userId" value={userId} />
        <input type="hidden" name="next" value={next} />
        <p>{t(words.intro)}</p>
        {line && <p>{t(line)}</p>}
        {actionData?.error && <ErrorMessage>{t(actionData.error)}</ErrorMessage>}
        <Button type="submit" variant="primary" block busy={busy} busyLabel={t(words.busy)}>
          {t(words.button)}
        </Button>
      </Form>
      {/* A plain link: it works in every state, offline too. */}
      <Button to={notNow} variant="ghost" block>
        {t("passkeyOffer.notNow")}
      </Button>
    </AuthCard>
  );
}

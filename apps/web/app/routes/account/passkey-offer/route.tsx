import type { Route } from "./+types/route";

import { auth } from "@caretook/data/i18n";
import { Form, redirect, useNavigation } from "react-router";
import { Button } from "~/components/ui/plain";
import { authClient } from "~/lib/auth/auth-client";
import {
  type AuthError,
  authMessages,
  passkeyFailureKey,
  requestFailure,
  unreached,
} from "~/lib/auth/authMessages";
import { markPasskeyHere, passkeyHere, platformPasskeySupported } from "~/lib/auth/passkeyDevice";
import { useSubmitOnce } from "~/lib/auth/useSubmitOnce";
import { whoseSession } from "~/lib/auth/whoseSession";
import { formString } from "~/lib/core/form";
import { safeRedirect } from "~/lib/core/redirect";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { AuthCard, ErrorMessage } from "../AuthCard";

// `/passkey-offer?next=`: after every sign-in without a passkey (a password,
// an emailed code or link, the two-factor step, an access code's or an
// invite's sign-up), on the way to `next` (B-3117). Shared by web + native,
// client-only. Set up passkey makes one on this device and goes on; Not now
// goes on, and the next such sign-in asks again. It goes straight on, showing
// nothing, when nobody is signed in (`next` then asks), in the native build,
// where the device can't make a passkey of its own, and where this device
// holds one of the account's already (passkeyDevice.ts). A passkey sign-in
// never comes here.

export const meta = () => [
  { title: textOf(auth)("passkeyOffer.title") },
  { name: "robots", content: "noindex" },
];

// No `import.meta.env` in clientLoader: React Router's route-chunk split then
// emits an empty clientLoader chunk, and a client-side hop here never ends.
// The native check is platformPasskeySupported's.
export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const next = safeRedirect(new URL(request.url).searchParams.get("next"));
  const { data, error } = await authClient.getSession().catch(unreached);
  // The offer is a nicety: with no answer (offline, a 429 or 5xx) it goes on, but says why.
  if (error) console.warn("Couldn't check who is signed in, so no passkey offer", error);
  const userId = data?.user.id;
  if (!userId || passkeyHere(userId) || !(await platformPasskeySupported())) throw redirect(next);
  return { userId, next };
}

type ActionData = { error: string };

export async function clientAction({ request }: Route.ClientActionArgs): Promise<ActionData> {
  const form = await request.formData();
  const next = safeRedirect(formString(form, "next"));
  const userId = formString(form, "userId");
  // The passkey goes on the session's account: only the one the page was
  // shown to. Someone else signed in since (another tab): the page asks again
  // for them; nobody: on to `next`, which asks who.
  const session = await whoseSession(userId);
  if (session === "another") throw redirect(request.url);
  if (session === "nobody") throw redirect(next);
  if (session === "unknown") return { error: authMessages.offline };
  const result = await authClient.passkey.addPasskey().catch(unreached);
  const error: AuthError = result.error;
  // This device holds one already: nothing to set up.
  if (!error || error.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") {
    if (userId) markPasskeyHere(userId);
    throw redirect(next);
  }
  return {
    error:
      passkeyFailureKey(error) === "passkeyCancelled"
        ? textOf(auth)("passkeyOffer.cancelled")
        : (requestFailure(error) ?? authMessages.failed),
  };
}

export default function PasskeyOffer({ loaderData, actionData }: Route.ComponentProps) {
  const { userId, next } = loaderData;
  const t = useText(auth);
  const submitOnce = useSubmitOnce();
  const busy = useNavigation().state !== "idle";
  return (
    <AuthCard title={t("passkeyOffer.heading")}>
      <Form method="post" onSubmit={submitOnce} className="space-y-3" data-passkey-offer="">
        <input type="hidden" name="userId" value={userId} />
        <input type="hidden" name="next" value={next} />
        <p>{t("passkeyOffer.intro")}</p>
        {actionData?.error && <ErrorMessage>{actionData.error}</ErrorMessage>}
        <Button type="submit" variant="primary" block busy={busy} busyLabel={t("passkeyOffer.settingUp")}>
          {t("passkeyOffer.setUp")}
        </Button>
      </Form>
      <Button to={next} variant="ghost" block>
        {t("passkeyOffer.notNow")}
      </Button>
    </AuthCard>
  );
}

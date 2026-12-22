import type { Route } from "./+types/route";

import { isPkce } from "@caretook/auth/pkce";
import { auth } from "@caretook/data/i18n";
import { useEffect } from "react";
import { Form, useNavigation } from "react-router";
import { Button } from "~/components/ui/plain";
import { authClient } from "~/lib/auth/auth-client";
import { authMessages, passkeyFailureKey, passkeyUserId, unreached } from "~/lib/auth/authMessages";
import { useSubmitOnce } from "~/lib/auth/useSubmitOnce";
import { formString } from "~/lib/core/form";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { handbackReturnUrl, isAndroid } from "~/lib/native/passkeyHandback";
import { AuthCard, ErrorMessage, StatusMessage } from "../AuthCard";

// `/native/passkey?challenge=`: the app's passkey sign-in, web
// only, client-only. The app opens it in Apple's sign-in window or Android's
// browser, since passkeys can't run on the app's own origin. The person signs in with their passkey
// (a press: browsers ask a passkey only after one), the server keeps a
// one-time code bound to the app's challenge (packages/auth nativeHandback),
// and the page sends the code back to our app and no other
// (`handbackReturnUrl`), with a button for a browser that doesn't follow the
// link on its own (Chrome may want a tap). Only the app that holds the
// challenge's verifier can redeem the code.

export const meta = () => [
  { title: textOf(auth)("nativePasskey.title") },
  { name: "robots", content: "noindex" },
];

export function clientLoader({ request }: Route.ClientLoaderArgs) {
  const challenge = new URL(request.url).searchParams.get("challenge") ?? "";
  return { challenge: isPkce(challenge) ? challenge : null };
}

type ActionData = { code: string } | { error: string };

export async function clientAction({ request }: Route.ClientActionArgs): Promise<ActionData> {
  const challenge = formString(await request.formData(), "challenge");
  if (!isPkce(challenge)) return { error: textOf(auth)("nativePasskey.noChallenge") };
  const signedIn = await authClient.signIn.passkey().catch(unreached);
  if (signedIn.error || !passkeyUserId(signedIn.data)) {
    const key = passkeyFailureKey(signedIn.error) ?? "passkeyFailed";
    return { error: textOf(auth)(`messages.${key}`) };
  }
  const minted = await authClient
    .$fetch<{ code: string }>("/native-handback/mint", { method: "POST", body: { challenge } })
    .catch(unreached);
  if (minted.error || !minted.data?.code) return { error: authMessages.failed };
  return { code: minted.data.code };
}

/** The way back to the app from this browser. */
const returnUrl = (code: string) =>
  handbackReturnUrl(code, { origin: window.location.origin, android: isAndroid(navigator.userAgent) });

export default function NativePasskey({ loaderData, actionData }: Route.ComponentProps) {
  const { challenge } = loaderData;
  const t = useText(auth);
  const submitOnce = useSubmitOnce();
  const busy = useNavigation().state !== "idle";
  const back = actionData && "code" in actionData ? returnUrl(actionData.code) : null;

  // Straight back to the app once signed in; the button stays for a browser that holds it.
  useEffect(() => {
    if (back) window.location.href = back;
  }, [back]);

  if (!challenge)
    return (
      <AuthCard title={t("nativePasskey.heading")}>
        <ErrorMessage>{t("nativePasskey.noChallenge")}</ErrorMessage>
      </AuthCard>
    );

  if (back)
    return (
      <AuthCard title={t("nativePasskey.heading")}>
        <StatusMessage>{t("nativePasskey.done")}</StatusMessage>
        <Button href={back} variant="primary" block data-handback-return="">
          {t("nativePasskey.back")}
        </Button>
      </AuthCard>
    );

  return (
    <AuthCard title={t("nativePasskey.heading")}>
      <Form method="post" onSubmit={submitOnce} className="space-y-3" data-native-passkey="">
        <input type="hidden" name="challenge" value={challenge} />
        <p>{t("nativePasskey.intro")}</p>
        {actionData && "error" in actionData && <ErrorMessage>{actionData.error}</ErrorMessage>}
        <Button type="submit" variant="primary" block busy={busy} busyLabel={t("nativePasskey.signingIn")}>
          {t("nativePasskey.signIn")}
        </Button>
      </Form>
    </AuthCard>
  );
}

import type { Route } from "./+types/route";

import { auth } from "@caretook/data/i18n";
import { LEGAL_REQUIRED_MESSAGE } from "@caretook/data/domain";
import { ORPCError } from "@orpc/client";
import { Form, redirect, useNavigation } from "react-router";
import { Button } from "~/components/ui/plain";
import { termsAgreed } from "~/lib/app-shell/me";
import { accountUrls } from "~/lib/auth/accountUrls";
import { useSubmitOnce } from "~/lib/auth/useSubmitOnce";
import { formString } from "~/lib/core/form";
import { safeRedirect, signInUrl } from "~/lib/core/redirect";
import { rpc } from "~/lib/core/rpc";
import { errorText } from "~/lib/i18n/errorText";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { isNetworkError } from "~/lib/sync/networkError";
import { AuthCard, ErrorMessage } from "../AuthCard";
import { LegalBox } from "../LegalAgreement";

// `/agree`: Caretook's terms, for an account made through an app that hasn't
// agreed to them yet. The /app frame sends such a person here before any
// screen shows, with the address they asked for as `redirectTo`. Shared by
// web + native, client-only. The box, Continue (`me.acceptTerms`, then on to
// that address) and Sign out. Signed out, it goes to sign-in and back; for
// someone who owes nothing, straight on. With no answer from the server the
// page shows, and Continue says it couldn't reach Caretook.

export const meta = () => [{ title: textOf(auth)("agree.title") }, { name: "robots", content: "noindex" }];

const isSignedOut = (e: unknown) => e instanceof ORPCError && e.code === "UNAUTHORIZED";

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const next = safeRedirect(new URL(request.url).searchParams.get("redirectTo"));
  try {
    const me = await rpc.me.get();
    if (me.termsDue === true) return { userId: me.id, next };
    // The device may still think they're owed: the frame would send them back here.
    termsAgreed(me.id);
  } catch (e) {
    if (isSignedOut(e)) throw redirect(signInUrl(request));
    if (!isNetworkError(e)) throw e;
    return { userId: null, next };
  }
  throw redirect(next);
}

type ActionData = { legalIssue?: string; error?: string };

export async function clientAction({ request }: Route.ClientActionArgs): Promise<ActionData> {
  const form = await request.formData();
  const userId = formString(form, "userId");
  if (form.get("legal") !== "on") return { legalIssue: LEGAL_REQUIRED_MESSAGE };
  try {
    // Named for whom the page was shown to: refused under anyone else's session.
    await rpc.me.acceptTerms({ legal: true }, userId ? { context: { forUser: userId } } : {});
  } catch (e) {
    if (isNetworkError(e)) return { error: textOf(auth)("messages.offline") };
    // Someone else is signed in now, or nobody: the page asks again who.
    if (isSignedOut(e)) throw redirect(request.url);
    return { error: errorText(e) };
  }
  if (userId) termsAgreed(userId);
  throw redirect(safeRedirect(formString(form, "redirectTo")));
}

export default function Agree({ loaderData, actionData }: Route.ComponentProps) {
  const { userId, next } = loaderData;
  const t = useText(auth);
  const submitOnce = useSubmitOnce();
  const navigation = useNavigation();
  const busy = navigation.state !== "idle";
  const signingOut = navigation.formAction === "/sign-out";
  return (
    <AuthCard title={t("agree.heading")}>
      <Form method="post" onSubmit={submitOnce} className="space-y-3" data-agree-form="">
        <input type="hidden" name="userId" value={userId ?? ""} />
        <input type="hidden" name="redirectTo" value={next} />
        <p className="text-sm">{t("agree.intro")}</p>
        <LegalBox error={actionData?.legalIssue} />
        {actionData?.error && <ErrorMessage>{actionData.error}</ErrorMessage>}
        <Button
          type="submit"
          variant="primary"
          block
          busy={busy && !signingOut}
          disabled={signingOut}
          busyLabel={t("agree.continuing")}
        >
          {t("agree.continue")}
        </Button>
      </Form>
      <Form method="post" action="/sign-out" onSubmit={submitOnce} className="text-center">
        {userId && <input type="hidden" name="userId" value={userId} />}
        <input type="hidden" name="redirectTo" value={accountUrls.signIn()} />
        <Button
          type="submit"
          variant="ghost"
          size="sm"
          busy={signingOut}
          disabled={busy && !signingOut}
          busyLabel={t("agree.signingOut")}
        >
          {t("agree.signOut")}
        </Button>
      </Form>
    </AuthCard>
  );
}

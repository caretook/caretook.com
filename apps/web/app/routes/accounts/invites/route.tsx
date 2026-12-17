import type { ShouldRevalidateFunctionArgs } from "react-router";
import type { Route } from "./+types/route";

import { auth, joining } from "@caretook/data/i18n";
import { ORPCError } from "@orpc/client";
import { data, redirect } from "react-router";
import { accountUrls } from "~/lib/auth/accountUrls";
import { authMessages } from "~/lib/auth/authMessages";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { formString } from "~/lib/core/form";
import { rpc } from "~/lib/core/rpc";
import { errorText } from "~/lib/i18n/errorText";
import { textOf } from "~/lib/i18n/text";
import { isNetworkError } from "~/lib/sync/networkError";
import { AppInvitesPage } from "./AppInvitesPage";

// /accounts/<slug>/invites (web only): the page an app's admins invite people
// from, in the app's name and logo. Client-only: every step is an API call.
// One form (an address, Send) and the app's invites, whichever admin sent
// them, newest first, a page at a time (`?page=`), with Resend and Cancel on a
// waiting or expired one. Signed out, the app's sign-in page and back here;
// someone who isn't one of its admins, or no such app, is not found (the
// server answers both alike).

export const meta = () => [
  { title: pageTitle(textOf(auth)("appInvites.title")) },
  { name: "robots", content: "noindex" },
];

const notFound = () => data("Not found", { status: 404 });

export async function clientLoader({ params, request }: Route.ClientLoaderArgs) {
  const { slug } = params;
  const page = Math.max(1, Math.floor(Number(new URL(request.url).searchParams.get("page")) || 1));
  try {
    const [app, listed] = await Promise.all([rpc.app.bySlug({ slug }), rpc.app.invite.list({ slug, page })]);
    if (!app) throw notFound();
    return { slug, page, app, ...listed, unreached: false as const };
  } catch (e) {
    if (e instanceof ORPCError) {
      if (e.code === "UNAUTHORIZED")
        throw redirect(accountUrls.signIn("password", accountUrls.appInvites(slug, page)));
      if (e.code === "NOT_FOUND") throw notFound();
    }
    if (isNetworkError(e)) return { slug, page, unreached: true as const };
    throw e;
  }
}

export type InvitesAction = {
  intent: string;
  ok: boolean;
  /** The invite a row's action was for. */
  id?: string;
  /** The address an invite was sent to. */
  email?: string;
  error?: string;
};

/** What a refused call says: the refusal's own words, which are written for people. */
const failure = (e: unknown): string => {
  if (isNetworkError(e)) return authMessages.offline;
  if (e instanceof ORPCError && e.code === "BAD_REQUEST" && !(e.data as { code?: string } | undefined)?.code)
    return textOf(joining)("form.checkForm");
  return errorText(e);
};

export async function clientAction({ request, params }: Route.ClientActionArgs): Promise<InvitesAction> {
  const { slug } = params;
  const form = await request.formData();
  const intent = formString(form, "intent");
  const id = formString(form, "id");
  try {
    if (intent === "send") {
      const sent = await rpc.app.invite.send({ slug, email: formString(form, "email").trim() });
      return { intent, ok: true, email: sent.email };
    }
    if (intent === "resend") {
      await rpc.app.invite.resend({ slug, id });
      return { intent, ok: true, id };
    }
    if (intent === "cancel") {
      await rpc.app.invite.cancel({ slug, id });
      return { intent, ok: true, id };
    }
    return { intent, ok: false, id, error: authMessages.failed };
  } catch (e) {
    return { intent, ok: false, id, error: failure(e) };
  }
}

// A refused step changed nothing to load again.
export function shouldRevalidate({ actionResult, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) {
  const result = actionResult as InvitesAction | undefined;
  if (result && !result.ok) return false;
  return defaultShouldRevalidate;
}

export default function AppInvites({ loaderData }: Route.ComponentProps) {
  return <AppInvitesPage {...loaderData} />;
}

import type { ShouldRevalidateFunctionArgs } from "react-router";
import type { MadeAccount, UsableAppInvite } from "./appInviteView";
import type { Route } from "./+types/route";

import { auth, joining } from "@caretook/data/i18n";
import { ORPCError } from "@orpc/client";
import { authClient } from "~/lib/auth/auth-client";
import { authMessages, newPasswordProblem, requestFailure, unreached } from "~/lib/auth/authMessages";
import { cookieSession } from "~/lib/auth/pendingSignOut";
import { sessionChanged } from "~/lib/auth/sessionEpoch";
import { sessionOutcome } from "~/lib/auth/sessionRules";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { formString } from "~/lib/core/form";
import { rpc } from "~/lib/core/rpc";
import { textOf } from "~/lib/i18n/text";
import { isNetworkError } from "~/lib/sync/networkError";
import { appInviteView, needsConsent } from "./appInviteView";
import { AppInvitePage } from "./AppInvitePage";

// /accounts/<slug>/invite/<token> (web only): the page an app's email invite
// opens, in the app's name and logo. Client-only: every step is an API call.
// Signed out, it makes a Caretook account with the invite's address and the
// app's terms, signs in to it and goes on to the app's home address (which
// starts the app's sign-in with Caretook); an address with an account is told
// to sign in, and comes back here. Signed in with the invite's address,
// Continue accepts it and goes on to the app; as someone else, it says who,
// with Sign out. An invite that can't be used says why, naming nobody. An
// invite to a care group names it; an `admin` one also says it opens the group
// in Caretook, and both steps go on only with the person's consent to what the
// group shares (Caretook's own words), which they send.
//
// The page may be stale: someone may have signed in from another tab. Create
// account asks first, and tells the server the page was shown to nobody, so
// it refuses the sign-up and the sign-in under a session begun since; Continue
// names the user it was shown to. Refused that way, nothing is done and the
// page loads again to say who is signed in now (the form isn't kept). An
// account made whose sign-in then fails is never offered the form again: the
// page offers to sign in to it.

export const meta = () => [
  { title: pageTitle(textOf(auth)("appInvite.title")) },
  { name: "robots", content: "noindex" },
];

/** Names nobody: refused under any session (packages/auth namedUser.ts). */
const FOR_NOBODY = { headers: { "x-caretook-user": "nobody" } };

/** The usable invite each token's page last showed: what its steps act on, never the address bar's. */
const shown = new Map<string, UsableAppInvite>();
/** Accounts made here whose sign-in hasn't finished, by token. */
const accountMade = new Map<string, MadeAccount>();

/**
 * Where the page goes once signed in: the app's home address, a full
 * navigation to another site. An object, so the component tests can stand in for it.
 */
export const appInviteExit = {
  go: (url: string) => window.location.assign(url),
};

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const { slug, token } = params;
  const [preview, session] = await Promise.all([
    rpc.app.invite.preview({ token }).then(
      (found) => found,
      (e: unknown) => {
        if (isNetworkError(e)) return null;
        // A token that isn't even token-shaped.
        if (e instanceof ORPCError && e.code === "BAD_REQUEST") return { state: "notFound" } as const;
        throw e;
      },
    ),
    authClient.getSession().then(sessionOutcome, () => ({ kind: "unknown" }) as const),
  ]);
  const account = session.kind === "ok" ? { id: session.data.user.id, email: session.data.user.email } : null;
  const unsure = session.kind === "unknown" || session.kind === "rateLimited";
  const view = appInviteView({
    preview,
    user: unsure ? "unknown" : account,
    slug,
    made: accountMade.get(token),
  });
  if (view.view === "signUp" || view.view === "continue") shown.set(token, view.invite);
  return { slug, token, view, user: account };
}

type ActionData = {
  intent: string;
  error?: string;
  /** The address already has an account: sign in to it instead. */
  exists?: boolean;
  /** The account was made, and signing in to it failed. */
  made?: boolean;
  /** Signed in: on the way to the app. */
  going?: boolean;
};

const errorCode = (e: unknown) =>
  e instanceof ORPCError ? (e.data as { code?: string } | undefined)?.code : undefined;
const isSignedOut = (e: unknown) => e instanceof ORPCError && e.code === "UNAUTHORIZED";

/** What a refused API call says: our messages are written for people. */
const apiFailure = (e: unknown): string => {
  if (isNetworkError(e)) return authMessages.offline;
  if (e instanceof ORPCError) {
    if (e.code === "TOO_MANY_REQUESTS") return authMessages.tooManyTries;
    if (e.code === "BAD_REQUEST" && !errorCode(e)) return textOf(joining)("form.checkForm");
    return e.message || authMessages.failed;
  }
  throw e;
};

/** Create account: the account, signed in to, then the app. Nothing at all under a session begun since. */
async function signUp(token: string, invite: UsableAppInvite, form: FormData): Promise<ActionData> {
  const intent = "signUp";
  const password = formString(form, "password");
  const problem = newPasswordProblem(password, formString(form, "confirm"));
  if (problem) return { intent, error: problem };
  if (form.get("appTerms") !== "on") return { intent, error: textOf(auth)("appContinue.notTicked") };
  const consent = needsConsent(invite);
  if (consent && form.get("consent") !== "on")
    return { intent, error: textOf(joining)("invite.tickToAgree") };
  const now = await cookieSession();
  if (now === "unknown") return { intent, error: authMessages.offline };
  // Someone signed in since: the page loads again to say who.
  if (now.userId !== null) {
    sessionChanged();
    return { intent };
  }
  const { email, app } = invite;
  try {
    await rpc.app.invite.signUp({
      token,
      name: formString(form, "name").trim(),
      email,
      password,
      appTerms: true,
      ...(consent ? { consent: true as const } : {}),
      forNobody: true,
    });
  } catch (e) {
    if (isSignedOut(e)) {
      sessionChanged();
      return { intent };
    }
    if (errorCode(e) === "ticket:accountExists") return { intent, exists: true };
    return { intent, error: apiFailure(e) };
  }
  accountMade.set(token, { app, email });
  // Verified already, so this signs straight in, unless someone has since.
  const { error } = await authClient.signIn
    .email({ email, password, fetchOptions: FOR_NOBODY })
    .catch(unreached);
  // Whoever is signed in now, the next check asks the server.
  sessionChanged();
  if (error) {
    // Refused for a session begun since (a wrong password has its own code): the page loads again to say whose.
    if (error.status === 401 && error.code === "UNAUTHORIZED") return { intent };
    // The page loads again too, to offer signing in to the account made.
    return { intent, made: true, error: requestFailure(error) ?? authMessages.failed };
  }
  appInviteExit.go(app.homeUrl);
  return { intent, going: true };
}

/** Continue: the invite accepted as the person the page was shown to, then the app. */
async function accept(token: string, invite: UsableAppInvite, form: FormData): Promise<ActionData> {
  const intent = "continue";
  const consent = needsConsent(invite);
  if (consent && form.get("consent") !== "on")
    return { intent, error: textOf(joining)("invite.tickToAgree") };
  const userId = formString(form, "userId");
  try {
    await rpc.app.invite.accept(
      { token, ...(consent ? { consent: true as const } : {}) },
      { context: { forUser: userId } },
    );
  } catch (e) {
    // Someone else since, or it changed: the page loads again to say what now.
    if (isSignedOut(e)) {
      if ((await cookieSession()) === "unknown") return { intent, error: authMessages.offline };
      return { intent };
    }
    const code = errorCode(e);
    if (code === "appInviteService:unusable" || code === "appInviteService:wrongEmail") return { intent };
    if (code === "appInviteService:alreadyInGroup")
      return { intent, error: textOf(auth)("appInvite.alreadyInGroup") };
    return { intent, error: apiFailure(e) };
  }
  appInviteExit.go(invite.app.homeUrl);
  return { intent, going: true };
}

export async function clientAction({ request, params }: Route.ClientActionArgs): Promise<ActionData> {
  const { token } = params;
  const form = await request.formData();
  const intent = formString(form, "intent");
  const invite = shown.get(token);
  if (!invite) return { intent, error: authMessages.failed };
  if (intent === "signUp") return signUp(token, invite, form);
  if (intent === "continue") return accept(token, invite, form);
  return { intent, error: authMessages.failed };
}

// A refused step changed nothing to load again; nor does leaving for the app.
export function shouldRevalidate({ actionResult, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) {
  const result = actionResult as ActionData | undefined;
  if (result?.made) return true;
  if (result?.error || result?.exists || result?.going) return false;
  return defaultShouldRevalidate;
}

export default function AppInvite({ loaderData, actionData }: Route.ComponentProps) {
  return <AppInvitePage {...loaderData} action={actionData} />;
}

import type { ShouldRevalidateFunctionArgs } from "react-router";
import type { InvitePreview, UsablePreview } from "./invitePage";
import type { Route } from "./+types/route";

import { common, consents, joining } from "@caretook/data/i18n";
import { SHARED_WITH_MEMBERS } from "@caretook/data/schema";
import { ORPCError } from "@orpc/client";
import { useLayoutEffect, useRef } from "react";
import { Form, Link, redirect, useNavigation, useRevalidator } from "react-router";
import { Button, CheckField, Field, LINK } from "~/components/ui/plain";
import { accountUrls } from "~/lib/auth/accountUrls";
import { appUrls } from "~/lib/app-shell/appUrls";
import { authClient } from "~/lib/auth/auth-client";
import { cookieSession } from "~/lib/auth/pendingSignOut";
import { sessionChanged } from "~/lib/auth/sessionEpoch";
import { sessionOutcome } from "~/lib/auth/sessionRules";
import {
  authMessages,
  MIN_PASSWORD_LENGTH,
  newPasswordProblem,
  requestFailure,
  unreached,
} from "~/lib/auth/authMessages";
import { useSubmitOnce } from "~/lib/auth/useSubmitOnce";
import { formString } from "~/lib/core/form";
import { HOLD_MS } from "~/lib/core/useHold";
import { rpc } from "~/lib/core/rpc";
import { requireSession } from "~/lib/auth/session";
import { waitForMembership } from "~/lib/care-groups/members.sync";
import { enterApp } from "~/lib/i18n/language";
import { RichText } from "~/lib/i18n/RichText";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { AuthCard, ErrorMessage, StatusMessage } from "../AuthCard";
import { LegalAgreement } from "../LegalAgreement";
import { invitedLine, inviteTitle, inviteView, isLink, joinLabel, roleMeaning } from "./invitePage";
import { LEGAL_REQUIRED_MESSAGE } from "@caretook/data/domain";
import { isNetworkError } from "~/lib/sync/networkError";

// `/invite/:token`: the page an email invite or an invite link opens. Shared
// by web + native, client-only: it reads the public `invite.preview`, and
// every step is an API call (online only). Signed out, it creates an account
// (with the invite's address, for an email invite; a link's account confirms
// its address by email first) or offers sign-in; signed in with that
// address, it shows what the group shares and asks for agreement before
// joining (an email invite) or asking to join (a link, which an owner or
// admin approves), with the legal box only for an account that hasn't agreed
// to the current versions (sign-up always has it); signed in as someone else than an email invite's
// address, it says so and offers to sign out. An invite that can't be used
// says why without naming the group, and leads on: to the app, or to sign-in and
// back here. A declined one has Undo, right after Decline and later.
//
// The page may be stale: someone else signed in, or the person out, from
// another tab. Join, Decline and Undo carry the user it was shown to and act only
// while the session is theirs, and Create account only while nobody is signed
// in; otherwise nothing is done, and the page loads again to say who is signed
// in now. The sign-up form refused that way is kept, hidden, as it was filled
// in but for the passwords, until they're signed out again: they never wait
// under another's session, and the form asks for them again. The server is
// told it was shown to nobody too, and refuses the sign-up and the sign-in
// under a session begun since the page asked. A sign-in refused, or failed,
// after the account was made never brings the form back: the page offers to
// sign in to the account.
//
// A reload that gets no answer, or finds the invite closed, keeps a mounted
// form the same way; one that gets a server error leaves the page as it was,
// the form on screen included, and says so. The next return to the tab asks again.

// Never leaves the person's own device: the token is in the URL.
export const meta = () => [
  { title: textOf(joining)("invite.title") },
  { name: "robots", content: "noindex" },
];

/** The consent's list of what the group shares, each item's key in the `consents` text. */
const SHARED_KEYS = {
  Timeline: "timeline",
  Notes: "notes",
  Vitals: "vitals",
  Medications: "medications",
  Providers: "providers",
} as const satisfies Record<(typeof SHARED_WITH_MEMBERS)[number], string>;

/**
 * Names nobody, as `forUser` names a user: refused under any session
 * (packages/auth namedUser.ts). Here, not in forUser.ts, which the app shell loads.
 */
const FOR_NOBODY = { headers: { "x-caretook-user": "nobody" } };

/** Invites whose account was made here but not signed in to: never offered Create account again. */
const accountMade = new Set<string>();

/** The page while its sign-up form is mounted, on screen or hidden. */
let formPage:
  | {
      token: string;
      preview: InvitePreview | null;
      /** The invite the form is for. */
      invite: UsablePreview;
      /** The form stays mounted whoever is signed in. */
      kept: boolean;
    }
  | undefined;

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const { token } = params;
  // A reload mustn't take the form with it.
  const before = formPage?.token === token ? formPage : undefined;
  const [found, session] = await Promise.all([
    rpc.invite.preview({ token }).then(
      (found) => found as InvitePreview,
      (e: unknown) => {
        if (isNetworkError(e)) return null;
        // A token that isn't even token-shaped.
        if (e instanceof ORPCError && e.code === "BAD_REQUEST") return { state: "notFound" } as const;
        if (before) return "failed" as const;
        throw e;
      },
    ),
    authClient.getSession().then(sessionOutcome, () => ({ kind: "unknown" }) as const),
    enterApp(),
  ]);
  const failed = found === "failed";
  let preview = failed ? (before?.preview ?? null) : found;
  // No answer about who is signed in: the signed-out form could be shown to someone who is. Try again instead.
  if (preview?.state === "usable" && (session.kind === "unknown" || session.kind === "rateLimited"))
    preview = null;
  const made = accountMade.has(token);
  /** The invite of the form to keep mounted, if there is one. */
  const keep =
    before && !made && (before.kept || failed || preview?.state !== "usable") ? before.invite : null;
  const account = session.kind === "ok" ? session.data.user : null;
  const user = account && { id: account.id, email: account.email, name: account.name };
  // If this read fails the box stays hidden: the server still refuses the
  // accept with `legalRequired`, and the form then shows it.
  const legalNeeded =
    user && preview?.state === "usable"
      ? await rpc.invite.legalNeeded().then(
          ({ needed }) => needed,
          () => false,
        )
      : false;
  return { token, preview, user, legalNeeded, failed, keep, made };
}

type ActionData = {
  intent: string;
  error?: string;
  legalIssue?: string;
  /** Show the page right after Decline: it went through, or its Undo was refused. */
  declined?: boolean;
  /** The account was made, and signing in to it failed. */
  made?: boolean;
};

const isSignedOut = (e: unknown) => e instanceof ORPCError && e.code === "UNAUTHORIZED";

const isLegalRequired = (e: unknown) =>
  e instanceof ORPCError &&
  (e.data as { code?: string } | undefined)?.code === "careGroupInviteService:legalRequired";

/** `userId` ("" for nobody): whose the session still is, as the page shows it; "unknown" with no answer. */
const sessionNow = async (userId: string): Promise<"theirs" | "nobody" | "another" | "unknown"> => {
  const now = await cookieSession();
  if (now === "unknown") return "unknown";
  if ((now.userId ?? "") === userId) return "theirs";
  // The app's next session check asks the server.
  sessionChanged();
  return now.userId === null ? "nobody" : "another";
};

/** What a refused API call says: our messages are written for people. */
const apiFailure = (e: unknown): string => {
  if (isNetworkError(e)) return authMessages.offline;
  if (e instanceof ORPCError) {
    if (e.code === "TOO_MANY_REQUESTS") return authMessages.tooManyTries;
    if (e.code === "BAD_REQUEST" && !(e.data as { code?: string } | undefined)?.code)
      return textOf(joining)("form.checkForm");
    return e.message || authMessages.failed;
  }
  throw e;
};

/**
 * Decline or its Undo (`call`), as whom the page was shown to ("" for nobody).
 * Neither `done` nor an `error`: the session is no longer theirs, nothing was
 * done, and the page loads again to say whose it is.
 */
const answerInvite = async (
  call: typeof rpc.invite.decline | typeof rpc.invite.undoDecline,
  token: string,
  userId: string,
): Promise<{ done?: boolean; error?: string }> => {
  // Asked first, and said to the server, which refuses a session begun since.
  const session = await sessionNow(userId);
  if (session === "unknown") return { error: authMessages.offline };
  if (session !== "theirs") return {};
  try {
    await Promise.all([
      userId
        ? call({ token, forUser: userId }, { context: { forUser: userId } })
        : call({ token, forNobody: true }),
      // The pressed button stays, busy, for the rest of a double press: the next page's may undo this one.
      new Promise((resolve) => setTimeout(resolve, HOLD_MS)),
    ]);
    return { done: true };
  } catch (e) {
    // Signed out, or someone else in, since the question. A page shown to
    // nobody was refused for a session, even one that has ended again.
    if (isSignedOut(e)) {
      const now = await sessionNow(userId);
      if (now === "unknown") return { error: authMessages.offline };
      if (now !== "theirs" || !userId) return {};
    }
    return { error: apiFailure(e) };
  }
};

export async function clientAction({ request, params }: Route.ClientActionArgs): Promise<ActionData> {
  const { token } = params;
  const form = await request.formData();
  const intent = formString(form, "intent");
  /** Whom the page was shown to; "" for nobody signed in. */
  const userId = formString(form, "userId");

  if (intent === "decline") {
    const { done, error } = await answerInvite(rpc.invite.decline, token, userId);
    return { intent, error, declined: done };
  }

  if (intent === "undoDecline") {
    const { error } = await answerInvite(rpc.invite.undoDecline, token, userId);
    // Refused, it stays on the page it was pressed on.
    return { intent, error, declined: !!error && form.get("justDeclined") === "on" };
  }

  if (intent === "signUp") {
    const email = formString(form, "email").trim();
    const password = formString(form, "password");
    const problem = newPasswordProblem(password, formString(form, "confirm"));
    if (problem) return { intent, error: problem };
    if (form.get("legal") !== "on") return { intent, legalIssue: LEGAL_REQUIRED_MESSAGE };
    // The new account's session would replace whoever has signed in since.
    const session = await sessionNow("");
    if (session === "unknown") return { intent, error: authMessages.offline };
    if (session === "another") {
      // Before the page loads again to say who: the form stays behind their view.
      if (formPage?.token === token) formPage.kept = true;
      return { intent };
    }
    let created: { verified: boolean };
    try {
      created = await rpc.invite.signUp({
        token,
        name: formString(form, "name").trim(),
        email,
        password,
        legal: true,
        forNobody: true,
      });
    } catch (e) {
      if (isSignedOut(e)) {
        // Someone signed in since the question: as when it finds them.
        sessionChanged();
        if (formPage?.token === token) formPage.kept = true;
        return { intent };
      }
      return { intent, error: apiFailure(e) };
    }
    if (!created.verified) {
      // A link's account confirms its address first: the emailed link signs
      // them in and brings them back here to ask to join. (An address that
      // already had an account gets the same page, and no new account.)
      const here = accountUrls.invite(token);
      await authClient.sendVerificationEmail({ email, callbackURL: here }).catch(() => undefined);
      throw redirect(accountUrls.verifyEmail(email, here));
    }
    // An email invite's account is verified already, so this signs straight in.
    const { error } = await authClient.signIn
      .email({ email, password, fetchOptions: FOR_NOBODY })
      .catch(unreached);
    if (error) {
      accountMade.add(token);
      // Whoever is signed in now, someone else or (an answer lost) the new account, the next check asks.
      sessionChanged();
      // Refused for a session begun since (a wrong password has its own code): the page loads again to say whose.
      if (error.status === 401 && error.code === "UNAUTHORIZED") return { intent };
      return { intent, made: true, error: requestFailure(error) ?? authMessages.failed };
    }
    sessionChanged();
    // It went through: no form to keep from here on.
    formPage = undefined;
    // A new URL, not the same one: password managers read that as a sign-up
    // that worked, and offer to save the password (B-666).
    throw redirect(accountUrls.inviteSignedUp(token));
  }

  if (intent === "accept") {
    if (formString(form, "consent") !== "on") return { intent, error: textOf(joining)("invite.tickToAgree") };
    let joined: { groupId: string; status: "joined" | "requested" };
    try {
      joined = await rpc.invite.accept(
        { token, consent: true, ...(form.get("legal") === "on" ? { legal: true as const } : {}) },
        { context: { forUser: userId } },
      );
    } catch (e) {
      if (isSignedOut(e)) {
        const session = await sessionNow(userId);
        if (session === "another") return { intent };
        if (session === "unknown") return { intent, error: authMessages.offline };
        throw redirect(accountUrls.signIn("password", accountUrls.invite(token)));
      }
      if (isLegalRequired(e)) return { intent, legalIssue: LEGAL_REQUIRED_MESSAGE };
      return { intent, error: apiFailure(e) };
    }
    // Asked to join (a link): home says it's waiting, and shows the group once approved.
    if (joined.status === "requested") throw redirect(appUrls.home());
    // Open the group once its membership has reached this device; until
    // then (a slow sync), the group list.
    const { user, db } = await requireSession(request);
    const here = await waitForMembership(db, { groupId: joined.groupId, userId: user.id });
    throw redirect(here ? appUrls.groupHome(joined.groupId) : appUrls.home());
  }

  return { intent, error: authMessages.failed };
}

// A refused step changed nothing to load again.
export function shouldRevalidate({ actionResult, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) {
  const result = actionResult as ActionData | undefined;
  if (result?.error || result?.legalIssue) return false;
  return defaultShouldRevalidate;
}

export default function Invite({ loaderData, actionData }: Route.ComponentProps) {
  const { token, preview, user, legalNeeded, failed, keep } = loaderData;
  const t = useText(joining);
  const words = useWords();

  if (actionData?.declined) {
    return (
      <AuthCard title={t("invite.declinedHeading")}>
        <StatusMessage>{t("invite.declined")}</StatusMessage>
        <DeclinedSteps token={token} user={user} error={pick(actionData, "undoDecline")} justDeclined />
      </AuthCard>
    );
  }

  const view = preview && inviteView(preview, user, words);
  const open = view && view.view !== "closed" ? view : null;
  const made = loaderData.made || !!actionData?.made;
  const signUpError = pick(actionData, "signUp");
  const formInvite = made ? null : view?.view === "signUp" ? view.invite : keep;
  const wrongAccount = view?.view === "wrongAccount";
  // One card whatever it shows, so a kept form is never mounted afresh.
  return (
    <AuthCard
      title={
        !view
          ? t("invite.heading")
          : view.view === "closed"
            ? view.title
            : wrongAccount
              ? t("invite.wrongAccountHeading")
              : inviteTitle(view.invite, words)
      }
    >
      {view?.view === "closed" && (
        <>
          <p data-invite-state={preview?.state} className="text-sm">
            {view.message}
          </p>
          {preview?.state === "declined" ? (
            <DeclinedSteps token={token} user={user} error={pick(actionData, "undoDecline")} />
          ) : (
            <WayOn token={token} user={user} />
          )}
        </>
      )}
      {wrongAccount ? (
        <p className="text-sm">
          <RichText
            of={joining}
            k="invite.wrongAccount"
            parts={{ strong: <strong /> }}
            values={{ email: view.signedInAs }}
          />
        </p>
      ) : (
        open && (
          <div className="space-y-1 text-sm">
            <p>{invitedLine(open.invite, words)}</p>
            <p className="text-muted">{roleMeaning(open.invite.role, words)}</p>
          </div>
        )
      )}
      {(!view || (failed && !actionData?.error)) && (
        <>
          <ErrorMessage>{authMessages.offline}</ErrorMessage>
          <Button to={accountUrls.invite(token)} variant={view ? undefined : "primary"} block>
            {t("form.tryAgain")}
          </Button>
        </>
      )}
      {wrongAccount && (
        <>
          <SignOutButton token={token} userId={user?.id} />
          <WayOn token={token} user={user} />
        </>
      )}
      {made && view?.view === "signUp" && (
        <>
          {signUpError && <ErrorMessage>{signUpError}</ErrorMessage>}
          <p data-account-made="" className="text-sm">
            {t("invite.accountReady")}
          </p>
          <Button to={accountUrls.signIn("password", accountUrls.invite(token))} variant="primary" block>
            {t("form.signIn")}
          </Button>
        </>
      )}
      {formInvite && (
        <SignUpForm
          key={token}
          page={loaderData}
          invite={formInvite}
          hidden={view?.view !== "signUp"}
          error={pick(actionData, "signUp")}
          legalIssue={pickLegal(actionData, "signUp")}
        />
      )}
      {view?.view === "consent" && (
        <ConsentForm
          // A tick is one person's consent: the next one's form starts empty.
          key={user?.id}
          invite={view.invite}
          userId={user?.id}
          signedInAs={user?.email}
          error={pick(actionData, "accept")}
          legalNeeded={legalNeeded}
          legalIssue={pickLegal(actionData, "accept")}
        />
      )}
      {/* A link can't be declined: whoever has it just doesn't ask. */}
      {open && !wrongAccount && !isLink(open.invite) && (
        <DeclineForm userId={user?.id} error={pick(actionData, "decline")} />
      )}
    </AuthCard>
  );
}

const pick = (data: ActionData | undefined, intent: string) =>
  data?.intent === intent ? data.error : undefined;
const pickLegal = (data: ActionData | undefined, intent: string) =>
  data?.intent === intent ? data.legalIssue : undefined;

function LegalBox({ error }: { error?: string }) {
  return (
    <CheckField
      className="mt-3 text-sm"
      name="legal"
      required
      nativeRequired
      error={error}
      data-legal-box=""
      label={<LegalAgreement />}
    />
  );
}

function SignUpForm({
  page,
  invite,
  hidden,
  error,
  legalIssue,
}: {
  page: Route.ComponentProps["loaderData"];
  invite: UsablePreview;
  hidden: boolean;
  error?: string;
  legalIssue?: string;
}) {
  const submitOnce = useSubmitOnce();
  const t = useText(joining);
  const busy = useNavigation().state !== "idle";
  const { token, preview, failed } = page;
  const ref = useRef<HTMLFormElement>(null);
  useLayoutEffect(() => {
    formPage = { token, preview, invite, kept: page.keep !== null };
    return () => {
      formPage = undefined;
    };
  }, [page, token, preview, invite]);
  useLayoutEffect(() => {
    if (!hidden) return;
    for (const input of ref.current?.querySelectorAll<HTMLInputElement>('[type="password"]') ?? [])
      input.value = "";
  }, [hidden]);
  const { revalidate } = useRevalidator();
  // Not behind a view the server answered with: coming back reloads nothing there.
  const waiting = failed || preview?.state !== "usable";
  useLayoutEffect(() => {
    if (!waiting) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") void revalidate();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [waiting, revalidate]);
  return (
    <>
      <Form
        ref={ref}
        method="post"
        hidden={hidden}
        onSubmit={submitOnce}
        className="space-y-1"
        data-invite-form="signUp"
      >
        <input type="hidden" name="intent" value="signUp" />
        {isLink(invite) ? (
          <Field kind="input" label={t("form.email")} required help={t("invite.linkEmailHelp")}>
            {(control) => (
              <input
                {...control}
                type="email"
                name="email"
                autoComplete="username"
                maxLength={254}
                required
              />
            )}
          </Field>
        ) : (
          <Field kind="input" label={t("form.email")} help={t("invite.addressHelp")}>
            {(control) => (
              <input
                {...control}
                type="email"
                name="email"
                autoComplete="username"
                value={invite.email ?? ""}
                readOnly
                aria-readonly="true"
              />
            )}
          </Field>
        )}
        <Field kind="input" label={t("form.name")} required>
          {(control) => <input {...control} name="name" autoComplete="name" maxLength={100} required />}
        </Field>
        <Field
          kind="input"
          label={t("form.password")}
          required
          help={t("form.passwordHelp", { min: MIN_PASSWORD_LENGTH })}
        >
          {(control) => (
            <input
              {...control}
              type="password"
              name="password"
              autoComplete="new-password"
              minLength={MIN_PASSWORD_LENGTH}
              required
            />
          )}
        </Field>
        <Field kind="input" label={t("form.passwordAgain")} required>
          {(control) => (
            <input {...control} type="password" name="confirm" autoComplete="new-password" required />
          )}
        </Field>
        <LegalBox error={legalIssue} />
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <Button
          type="submit"
          variant="primary"
          block
          className="mt-2"
          busy={busy}
          busyLabel={t("invite.creatingAccount")}
        >
          {t("invite.createAccount")}
        </Button>
      </Form>
      <p className="text-center text-sm" hidden={hidden}>
        <RichText
          of={joining}
          k="form.haveAccount"
          parts={{
            signIn: <Link to={accountUrls.signIn("password", accountUrls.invite(token))} className={LINK} />,
          }}
        />
      </p>
    </>
  );
}

/** Whom the form was shown to ("": nobody), so on a stale tab it never acts as whoever has signed in since. */
const ShownTo = ({ userId = "" }: { userId?: string }) => (
  <input type="hidden" name="userId" value={userId} />
);

function ConsentForm({
  invite,
  userId,
  signedInAs,
  error,
  legalNeeded,
  legalIssue,
}: {
  invite: UsablePreview;
  userId?: string;
  signedInAs?: string;
  error?: string;
  legalNeeded: boolean;
  legalIssue?: string;
}) {
  const submitOnce = useSubmitOnce();
  const t = useText(joining);
  const tc = useText(consents);
  const words = useWords();
  const busy = useNavigation().state !== "idle";
  return (
    <Form method="post" onSubmit={submitOnce} className="space-y-3" data-invite-form="accept">
      <input type="hidden" name="intent" value="accept" />
      <ShownTo userId={userId} />
      {signedInAs && <p className="text-muted text-sm">{t("invite.signedInAs", { email: signedInAs })}</p>}
      <div className="text-sm">
        <p className="font-medium">
          {invite.groupName ? t("invite.sharesNamed", { name: invite.groupName }) : t("invite.sharesUnnamed")}
        </p>
        <ul className="list-disc ps-5">
          {SHARED_WITH_MEMBERS.map((item) => (
            <li key={item}>{tc(`shared.${SHARED_KEYS[item]}`)}</li>
          ))}
        </ul>
      </div>
      {isLink(invite) ? (
        <p className="text-muted text-sm">{t("invite.approvalNote")}</p>
      ) : (
        <p className="text-muted text-sm">{t("invite.attested", { text: tc("attestation") })}</p>
      )}
      <CheckField className="text-sm" name="consent" required nativeRequired label={tc("join")} />
      {(legalNeeded || legalIssue) && <LegalBox error={legalIssue} />}
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <Button type="submit" variant="primary" block busy={busy}>
        {joinLabel(invite, busy, words)}
      </Button>
    </Form>
  );
}

function DeclineForm({ userId, error }: { userId?: string; error?: string }) {
  const submitOnce = useSubmitOnce();
  const t = useText(joining);
  const busy = useNavigation().state !== "idle";
  return (
    <Form method="post" onSubmit={submitOnce} className="text-center" data-invite-form="decline">
      <input type="hidden" name="intent" value="decline" />
      <ShownTo userId={userId} />
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <Button type="submit" variant="ghost" size="sm" busy={busy}>
        {t("invite.decline")}
      </Button>
    </Form>
  );
}

type PageUser = Route.ComponentProps["loaderData"]["user"];

/** Where a page with no invite to answer leads: the app, or sign-in and back here. */
function WayOn({ token, user }: { token: string; user: PageUser }) {
  const t = useText(joining);
  return (
    <Button to={user ? appUrls.home() : accountUrls.signIn("password", accountUrls.invite(token))} block>
      {user ? t("form.goHome") : t("form.signIn")}
    </Button>
  );
}

/** What a declined invite offers, right after Decline and later: Undo, and the way on. */
function DeclinedSteps({
  token,
  user,
  error,
  justDeclined = false,
}: {
  token: string;
  user: PageUser;
  error?: string;
  justDeclined?: boolean;
}) {
  const t = useText(joining);
  return (
    <>
      {user && <p className="text-muted text-sm">{t("invite.signedInAs", { email: user.email })}</p>}
      <UndoDeclineForm userId={user?.id} error={error} justDeclined={justDeclined} />
      <WayOn token={token} user={user} />
    </>
  );
}

function UndoDeclineForm({
  userId,
  error,
  justDeclined,
}: {
  userId?: string;
  error?: string;
  /** On the page right after Decline, which a refusal keeps. */
  justDeclined: boolean;
}) {
  const submitOnce = useSubmitOnce();
  const t = useText(common);
  const busy = useNavigation().state !== "idle";
  return (
    <Form method="post" onSubmit={submitOnce} className="space-y-3" data-invite-form="undoDecline">
      <input type="hidden" name="intent" value="undoDecline" />
      <ShownTo userId={userId} />
      {justDeclined && <input type="hidden" name="justDeclined" value="on" />}
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <Button type="submit" block busy={busy}>
        {t("kit.undo")}
      </Button>
    </Form>
  );
}

function SignOutButton({ token, userId }: { token: string; userId?: string }) {
  const submitOnce = useSubmitOnce();
  const t = useText(joining);
  const busy = useNavigation().state !== "idle";
  return (
    <Form method="post" action="/sign-out" onSubmit={submitOnce}>
      <ShownTo userId={userId} />
      <input type="hidden" name="redirectTo" value={accountUrls.invite(token)} />
      <Button type="submit" variant="primary" block busy={busy} busyLabel={t("invite.signingOut")}>
        {t("invite.signOut")}
      </Button>
    </Form>
  );
}

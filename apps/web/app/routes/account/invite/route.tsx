import type { ShouldRevalidateFunctionArgs } from "react-router";
import type { InvitePreview, UsablePreview } from "./invitePage";
import type { Route } from "./+types/route";

import { ATTESTATION_TEXT, CONSENT_TEXT, SHARED_WITH_MEMBERS } from "@caretook/data/schema";
import { ORPCError } from "@orpc/client";
import { useLayoutEffect, useRef, useState } from "react";
import { Form, Link, redirect, useNavigation } from "react-router";
import { Button, CheckField, Field, LINK } from "~/components/ui/plain";
import { accountUrls } from "~/lib/auth/accountUrls";
import { appUrls } from "~/lib/app-shell/appUrls";
import { authClient } from "~/lib/auth/auth-client";
import { cookieSession } from "~/lib/auth/pendingSignOut";
import { sessionChanged } from "~/lib/auth/sessionEpoch";
import { sessionOutcome } from "~/lib/auth/sessionRules";
import { authMessages, newPasswordProblem, requestFailure } from "~/lib/auth/authMessages";
import { useSubmitOnce } from "~/lib/auth/useSubmitOnce";
import { formString } from "~/lib/core/form";
import { rpc } from "~/lib/core/rpc";
import { requireSession } from "~/lib/auth/session";
import { waitForMembership } from "~/lib/care-groups/members.sync";
import { enterApp } from "~/lib/i18n/language";
import { AuthCard, ErrorMessage, StatusMessage } from "../AuthCard";
import { LegalAgreement } from "../LegalAgreement";
import {
  invitedLine,
  inviteTitle,
  inviteView,
  isLink,
  joinLabel,
  LINK_APPROVAL_NOTE,
  roleMeaning,
} from "./invitePage";
import { LEGAL_REQUIRED_MESSAGE } from "@caretook/data/domain";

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
// says why without naming the group.
//
// The page may be stale: someone else signed in, or the person out, from
// another tab. Join and Decline carry the user it was shown to and act only
// while the session is theirs, and Create account only while nobody is signed
// in; otherwise nothing is done, and the page loads again to say who is signed
// in now. The sign-up form refused that way is kept, hidden, as it was filled
// in but for the passwords, until they're signed out again: they never wait
// under another's session, and the form asks for them again.

// Never leaves the person's own device: the token is in the URL.
export const meta = () => [{ title: "Invitation · Caretook" }, { name: "robots", content: "noindex" }];

const isNetworkError = (e: unknown) => e instanceof TypeError;

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const { token } = params;
  const [preview, session] = await Promise.all([
    rpc.invite.preview({ token }).then(
      (found) => found as InvitePreview,
      (e: unknown) => {
        if (isNetworkError(e)) return null;
        // A token that isn't even token-shaped.
        if (e instanceof ORPCError && e.code === "BAD_REQUEST") return { state: "notFound" } as const;
        throw e;
      },
    ),
    authClient.getSession().then(sessionOutcome, () => ({ kind: "unknown" }) as const),
    enterApp(),
  ]);
  // No answer about who is signed in: the signed-out form could be shown to someone who is. Try again instead.
  if (preview?.state === "usable" && (session.kind === "unknown" || session.kind === "rateLimited"))
    return { token, preview: null, user: null, legalNeeded: false };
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
  return { token, preview, user, legalNeeded };
}

type ActionData = {
  intent: string;
  error?: string;
  legalIssue?: string;
  declined?: boolean;
  /** Create account, refused because someone is signed in. */
  keepForm?: true;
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
      return "Check the form and try again.";
    return e.message || authMessages.failed;
  }
  throw e;
};

export async function clientAction({ request, params }: Route.ClientActionArgs): Promise<ActionData> {
  const { token } = params;
  const form = await request.formData();
  const intent = formString(form, "intent");
  /** Whom the page was shown to; "" for nobody signed in. */
  const userId = formString(form, "userId");

  if (intent === "decline") {
    // Asked first, and said to the server, which refuses a session begun since.
    const session = await sessionNow(userId);
    if (session === "unknown") return { intent, error: authMessages.offline };
    if (session !== "theirs") return { intent };
    try {
      if (userId) await rpc.invite.decline({ token, forUser: userId }, { context: { forUser: userId } });
      else await rpc.invite.decline({ token, forNobody: true });
      return { intent, declined: true };
    } catch (e) {
      // Signed out, or someone else in, since the question. A page shown to
      // nobody was refused for a session, even one that has ended again.
      if (isSignedOut(e)) {
        const now = await sessionNow(userId);
        if (now === "unknown") return { intent, error: authMessages.offline };
        if (now !== "theirs" || !userId) return { intent };
      }
      return { intent, error: apiFailure(e) };
    }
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
    if (session === "another") return { intent, keepForm: true };
    let created: { verified: boolean };
    try {
      created = await rpc.invite.signUp({
        token,
        name: formString(form, "name").trim(),
        email,
        password,
        legal: true,
      });
    } catch (e) {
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
    const { error } = await authClient.signIn.email({ email, password });
    if (error) return { intent, error: requestFailure(error) ?? authMessages.failed };
    sessionChanged();
    // A new URL, not the same one: password managers read that as a sign-up
    // that worked, and offer to save the password (B-666).
    throw redirect(accountUrls.inviteSignedUp(token));
  }

  if (intent === "accept") {
    if (formString(form, "consent") !== "on") return { intent, error: "Tick the box to agree first." };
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
  const { token, preview, user, legalNeeded } = loaderData;
  /** The sign-up form, refused under someone's session, stays mounted behind their view (once per result). */
  const [kept, setKept] = useState<{ result?: ActionData; form: boolean }>({ form: false });
  if (actionData?.keepForm && kept.result !== actionData) setKept({ result: actionData, form: true });

  if (actionData?.declined) {
    return (
      <AuthCard title="Invitation declined">
        <StatusMessage>You declined the invitation. The person who sent it will see that.</StatusMessage>
      </AuthCard>
    );
  }

  if (!preview) {
    return (
      <AuthCard title="Invitation">
        <ErrorMessage>{authMessages.offline}</ErrorMessage>
        <Button to={accountUrls.invite(token)} variant="primary" block>
          Try again
        </Button>
      </AuthCard>
    );
  }

  const view = inviteView(preview, user);
  if (view.view === "closed") {
    return (
      <AuthCard title={view.title}>
        <p data-invite-state={preview.state} className="text-sm">
          {view.message}
        </p>
        <Button to={user ? appUrls.home() : accountUrls.signIn()} block>
          {user ? "Go to Caretook" : "Sign in"}
        </Button>
      </AuthCard>
    );
  }

  const { invite } = view;
  const wrongAccount = view.view === "wrongAccount";
  return (
    <AuthCard title={wrongAccount ? "This invitation is for another email address" : inviteTitle(invite)}>
      {wrongAccount ? (
        <p className="text-sm">
          You're signed in as <strong>{view.signedInAs}</strong>, but the invitation was sent to a different
          address. Sign out, then sign in or create an account with the address it was sent to.
        </p>
      ) : (
        <div className="space-y-1 text-sm">
          <p>{invitedLine(invite)}</p>
          <p className="text-muted">{roleMeaning(invite.role)}</p>
        </div>
      )}
      {wrongAccount && <SignOutButton token={token} userId={user?.id} />}
      {(view.view === "signUp" || kept.form) && (
        <SignUpForm
          token={token}
          invite={invite}
          hidden={view.view !== "signUp"}
          // Sent again, it's kept only if refused again: one that goes through takes it away.
          onSend={() => setKept((was) => ({ ...was, form: false }))}
          error={pick(actionData, "signUp")}
          legalIssue={pickLegal(actionData, "signUp")}
        />
      )}
      {view.view === "consent" && (
        <ConsentForm
          // A tick is one person's consent: the next one's form starts empty.
          key={user?.id}
          invite={invite}
          userId={user?.id}
          signedInAs={user?.email}
          error={pick(actionData, "accept")}
          legalNeeded={legalNeeded}
          legalIssue={pickLegal(actionData, "accept")}
        />
      )}
      {/* A link can't be declined: whoever has it just doesn't ask. */}
      {!wrongAccount && !isLink(invite) && (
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
  token,
  invite,
  hidden,
  onSend,
  error,
  legalIssue,
}: {
  token: string;
  invite: UsablePreview;
  hidden: boolean;
  onSend: () => void;
  error?: string;
  legalIssue?: string;
}) {
  const submitOnce = useSubmitOnce();
  const busy = useNavigation().state !== "idle";
  const ref = useRef<HTMLFormElement>(null);
  useLayoutEffect(() => {
    if (!hidden) return;
    for (const input of ref.current?.querySelectorAll<HTMLInputElement>('[type="password"]') ?? [])
      input.value = "";
  }, [hidden]);
  return (
    <>
      <Form
        ref={ref}
        method="post"
        hidden={hidden}
        onSubmit={(event) => {
          onSend();
          submitOnce(event);
        }}
        className="space-y-1"
        data-invite-form="signUp"
      >
        <input type="hidden" name="intent" value="signUp" />
        {isLink(invite) ? (
          <Field kind="input" label="Email" required help="We'll email you a link to confirm it.">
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
          <Field kind="input" label="Email" help="The invitation is for this address.">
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
        <Field kind="input" label="Your name" required>
          {(control) => <input {...control} name="name" autoComplete="name" maxLength={100} required />}
        </Field>
        <Field kind="input" label="Password" required help="At least 12 characters.">
          {(control) => (
            <input
              {...control}
              type="password"
              name="password"
              autoComplete="new-password"
              minLength={12}
              required
            />
          )}
        </Field>
        <Field kind="input" label="Password again" required>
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
          busyLabel="Creating your account…"
        >
          Create account
        </Button>
      </Form>
      <p className="text-center text-sm" hidden={hidden}>
        Already have a Caretook account?{" "}
        <Link to={accountUrls.signIn("password", accountUrls.invite(token))} className={LINK}>
          Sign in
        </Link>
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
  const busy = useNavigation().state !== "idle";
  const group = invite.groupName ? `${invite.groupName}'s care group` : "This care group";
  return (
    <Form method="post" onSubmit={submitOnce} className="space-y-3" data-invite-form="accept">
      <input type="hidden" name="intent" value="accept" />
      <ShownTo userId={userId} />
      {signedInAs && <p className="text-muted text-sm">You're signed in as {signedInAs}.</p>}
      <div className="text-sm">
        <p className="font-medium">{group} shares:</p>
        <ul className="list-disc ps-5">
          {SHARED_WITH_MEMBERS.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
      {isLink(invite) ? (
        <p className="text-muted text-sm">{LINK_APPROVAL_NOTE}</p>
      ) : (
        <p className="text-muted text-sm">The person who invited you confirmed: “{ATTESTATION_TEXT}”</p>
      )}
      <CheckField className="text-sm" name="consent" required nativeRequired label={CONSENT_TEXT} />
      {(legalNeeded || legalIssue) && <LegalBox error={legalIssue} />}
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <Button type="submit" variant="primary" block busy={busy}>
        {joinLabel(invite, busy)}
      </Button>
    </Form>
  );
}

function DeclineForm({ userId, error }: { userId?: string; error?: string }) {
  const submitOnce = useSubmitOnce();
  const busy = useNavigation().state !== "idle";
  return (
    <Form method="post" onSubmit={submitOnce} className="text-center" data-invite-form="decline">
      <input type="hidden" name="intent" value="decline" />
      <ShownTo userId={userId} />
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <Button type="submit" variant="ghost" size="sm" busy={busy}>
        Decline invitation
      </Button>
    </Form>
  );
}

function SignOutButton({ token, userId }: { token: string; userId?: string }) {
  const submitOnce = useSubmitOnce();
  const busy = useNavigation().state !== "idle";
  return (
    <Form method="post" action="/sign-out" onSubmit={submitOnce}>
      <ShownTo userId={userId} />
      <input type="hidden" name="redirectTo" value={accountUrls.invite(token)} />
      <Button type="submit" variant="primary" block busy={busy} busyLabel="Signing out…">
        Sign out
      </Button>
    </Form>
  );
}

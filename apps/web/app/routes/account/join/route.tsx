import type { ShouldRevalidateFunctionArgs } from "react-router";
import type { Words } from "@caretook/data/i18n";
import type { CodePreview, JoinStep } from "./joinPage";
import type { Route } from "./+types/route";
import type { CallRefusal } from "../callRefusal";

import { ENGLISH, joining } from "@caretook/data/i18n";
import { newCareGroupZSchema } from "@caretook/data/schema";
import { ORPCError } from "@orpc/client";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Form, Link, redirect, useNavigation, useRevalidator } from "react-router";
import { NewGroupFields, newGroupFromForm } from "~/components/groups";
import { Button, CheckField, Field, LINK } from "~/components/ui/plain";
import { FOR_NOBODY } from "~/lib/auth/forNobody";
import { answerOf } from "~/lib/auth/signInLimit";
import { accountUrls } from "~/lib/auth/accountUrls";
import { appUrls } from "~/lib/app-shell/appUrls";
import { authClient } from "~/lib/auth/auth-client";
import { authMessages, MIN_PASSWORD_LENGTH, newPasswordProblem } from "~/lib/auth/authMessages";
import { sessionChanged } from "~/lib/auth/sessionEpoch";
import { useSubmitOnce } from "~/lib/auth/useSubmitOnce";
import { formString } from "~/lib/core/form";
import { rpc } from "~/lib/core/rpc";
import { NEW_GROUP_LINK_STATE } from "~/lib/care-groups/newGroupLink";
import { enterApp } from "~/lib/i18n/language";
import { RichText } from "~/lib/i18n/RichText";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { AuthCard, ErrorMessage } from "../AuthCard";
import { callRefusal, refusalIn } from "../callRefusal";
import { useSiteLanguage } from "../../marketing/site/language";
import { LegalAgreement } from "../LegalAgreement";
import { closedCode, stepForIssues } from "./joinPage";
import { LEGAL_REQUIRED_MESSAGE } from "@caretook/data/domain";
import { isNetworkError } from "~/lib/sync/networkError";

// `/join/:code`: a staff access code's link (printed as a QR code). Shared by
// web + native, client-only. Signed out, it's a two-step form: your account
// (name, email, password), then who you care for. One API call creates the
// account and the care group, with you as its owner, then a confirmation
// email goes out: once the address is confirmed, /app opens the new group's
// timeline. A waitlist invite's code with the address it was emailed to needs
// no confirming: it signs straight in (B-3103). An address that already has an account sees the same "check your
// email" and gets an email saying to sign in instead. Signed in, it points at
// New care group instead. A code that can't be used says why, plainly.
//
// The page may be stale: someone signed in from another tab since it was shown
// signed out. Create care group then makes nothing, and the page loads again
// to say who is signed in. The form refused that way is kept, hidden, as it
// was filled in but for the passwords, which never wait under another's
// session, until they're signed out again: coming back to the tab asks. A
// server error then keeps the page as it was, and the next return asks again.
// With no word of who is signed in, a covered form stays covered.

export const meta = () => [{ title: textOf(joining)("join.title") }, { name: "robots", content: "noindex" }];

/** How long the question of who is signed in may hold up Create care group. */
const ANSWER_MS = 3000;

/**
 * Who is signed in: their email, `null` for nobody, `unknown` with no answer (offline, a 429, a server
 * error). `fresh` asks past the cookie's cached copy, and waits only so long. `cookieSession`'s question
 * and `sessionOutcome`'s rule, kept here: importing either module adds a chunk to the app shell's list.
 */
const signedIn = async ({ fresh }: { fresh: boolean }): Promise<{ email: string } | null | "unknown"> => {
  const answer = await authClient
    .getSession(
      fresh
        ? { query: { disableCookieCache: true }, fetchOptions: { signal: AbortSignal.timeout(ANSWER_MS) } }
        : undefined,
    )
    .catch(() => null);
  if (answer?.data) return { email: answer.data.user.email };
  const status = answer?.error?.status;
  return answer && (!answer.error || status === 401 || status === 403) ? null : "unknown";
};

type JoinData = {
  code: string;
  preview: CodePreview | null;
  user: { email: string } | null;
  /** Whether the server said who is signed in, if anyone. */
  asked: boolean;
  /** The server failed on a reload: the code is as the page last had it. */
  failed: boolean;
};

/** What the page shows while its form is mounted, on screen or behind a cover. */
let formPage: JoinData | undefined;

export async function clientLoader({ params }: Route.ClientLoaderArgs): Promise<JoinData> {
  // A server error on a reload mustn't take the form with it.
  const before = formPage?.code === params.code ? formPage : undefined;
  const [preview, session] = await Promise.all([
    rpc.accessCode.preview({ code: params.code }).then(
      (found) => found as CodePreview,
      (e: unknown) => {
        if (isNetworkError(e)) return null;
        if (e instanceof ORPCError && e.code === "BAD_REQUEST") return { state: "notFound" } as const;
        if (before) return "failed" as const;
        throw e;
      },
    ),
    signedIn({ fresh: false }),
    enterApp(),
  ]);
  const failed = preview === "failed";
  const asked = session !== "unknown";
  const covered = !!before && coverFor(before, ENGLISH) !== null;
  const loaded: JoinData = {
    code: params.code,
    preview: failed ? (before?.preview ?? null) : preview,
    // No word of who is signed in: a form kept behind someone's view stays there.
    user: asked ? session : failed || covered ? (before?.user ?? null) : null,
    asked,
    failed,
  };
  // Nor is it uncovered: a cover that named nobody stays too.
  return !asked && covered && !coverFor(loaded, ENGLISH) ? { ...loaded, preview: before.preview } : loaded;
}

type ActionData = {
  /** A form problem in words, or the call's refusal, said in the page's language where it's shown. */
  error: string | CallRefusal;
  issues: { path: string; message: string }[];
  /** Refused because someone is signed in: the form stays as it is. */
  keepForm?: true;
};

export async function clientAction({ request, params }: Route.ClientActionArgs): Promise<ActionData> {
  const form = await request.formData();
  const email = formString(form, "email").trim();
  const password = formString(form, "password");
  const problem = newPasswordProblem(password, formString(form, "confirm"));
  if (problem) return { error: problem, issues: [{ path: "password", message: problem }] };
  const group = newCareGroupZSchema.safeParse(newGroupFromForm(form));
  if (!group.success) {
    return {
      error: "",
      issues: group.error.issues.map((i) => ({ path: `group.${i.path.join(".")}`, message: i.message })),
    };
  }
  if (form.get("legal") !== "on") {
    return { error: "", issues: [{ path: "legal", message: LEGAL_REQUIRED_MESSAGE }] };
  }
  const someoneIn = (): ActionData => {
    // The app's next session check asks the server.
    sessionChanged();
    return { error: "", issues: [], keepForm: true };
  };
  // Asked first, and said to the server, which refuses a session begun since: the account and group are for whoever the page was shown to, never made under another's session.
  const now = await signedIn({ fresh: true });
  if (now === "unknown") return { error: { said: "offline" }, issues: [] };
  if (now) return someoneIn();
  let created: { verified: boolean };
  try {
    created = await rpc.accessCode.signUp({
      code: params.code,
      name: formString(form, "name").trim(),
      email,
      password,
      group: group.data,
      legal: true,
      forNobody: true,
    });
  } catch (e) {
    if (e instanceof ORPCError && e.code === "UNAUTHORIZED") return someoneIn();
    return { error: isNetworkError(e) ? { said: "offline" } : callRefusal(e), issues: [] };
  }
  // Through the passkey offer, as after any sign-in without one (B-3117).
  const next = accountUrls.passkeyOffer(appUrls.home());
  if (created.verified) {
    // A waitlist invite's code with the address it went to: that email proved
    // it, so this signs straight in (B-3103). Refused (someone signed in
    // since, or an answer lost), the sign-in page takes it from there.
    const { error } = await answerOf((fetchOptions) =>
      authClient.signIn.email({ email, password, fetchOptions: { ...FOR_NOBODY, ...fetchOptions } }),
    );
    sessionChanged();
    throw redirect(error ? accountUrls.signIn() : next);
  }
  // Confirm the address, then open Caretook, which goes straight to the new
  // group (the only one). An address that already has an account lands here
  // too, and gets an email saying to sign in (B-67): the answer doesn't say
  // which it was.
  await answerOf((fetchOptions) =>
    authClient.sendVerificationEmail({ email, callbackURL: next, fetchOptions }),
  ).catch(() => undefined);
  throw redirect(accountUrls.verifyEmail(email, next));
}

// A refused sign-up changed nothing: keep the form as it is, unless the page must say who is signed in.
export function shouldRevalidate({ actionResult, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) {
  const result = actionResult as ActionData | undefined;
  return result && !result.keepForm ? false : defaultShouldRevalidate;
}

/** What the page shows instead of the form: none when the form is the page. */
type Cover = { title: string; body: ReactNode };

const coverFor = ({ code, preview, user }: JoinData, words: Words): Cover | null => {
  const t = words.of(joining);
  if (!preview) {
    return {
      title: t("join.heading"),
      body: (
        <>
          <ErrorMessage>{authMessages.offline}</ErrorMessage>
          <Button to={accountUrls.join(code)} variant="primary" block>
            {t("form.tryAgain")}
          </Button>
        </>
      ),
    };
  }

  if (preview.state !== "usable") {
    const closed = closedCode(preview.state, words);
    return {
      title: closed.title,
      body: (
        <>
          <p data-code-state={preview.state} className="text-sm">
            {closed.message}
          </p>
          <Button to={user ? appUrls.home() : accountUrls.signIn()} block>
            {user ? t("form.goHome") : t("form.signIn")}
          </Button>
        </>
      ),
    };
  }

  if (user) {
    return {
      title: t("join.haveAccountHeading"),
      body: (
        <>
          <p className="text-sm">
            <RichText
              of={joining}
              k="join.haveAccount"
              parts={{ strong: <strong /> }}
              values={{ email: user.email }}
            />
          </p>
          <Button to={appUrls.newGroup()} state={NEW_GROUP_LINK_STATE} variant="primary" block>
            {t("join.newGroup")}
          </Button>
          <Button to={appUrls.home()} variant="ghost" block>
            {t("form.goHome")}
          </Button>
        </>
      ),
    };
  }

  return null;
};

export default function Join({ loaderData, actionData }: Route.ComponentProps) {
  const { code, failed } = loaderData;
  const words = useWords();
  /** The code whose form was refused under someone's session, or met a server error: kept behind the cover. */
  const [kept, setKept] = useState<string>();
  if ((actionData?.keepForm || failed) && kept !== code) setKept(code);

  const cover = coverFor(loaderData, words);
  if (cover && kept !== code) return <AuthCard title={cover.title}>{cover.body}</AuthCard>;
  return <JoinForm key={code} actionData={actionData} cover={cover} page={loaderData} />;
}

function JoinForm({
  actionData,
  cover,
  page,
}: {
  actionData: ActionData | undefined;
  cover: Cover | null;
  page: JoinData;
}) {
  const submitOnce = useSubmitOnce();
  const t = useText(joining);
  const language = useSiteLanguage();
  // A call's refusal in the language on screen now; a form problem is already words.
  const refused =
    actionData &&
    (typeof actionData.error === "string"
      ? { error: actionData.error, issues: actionData.issues }
      : refusalIn(actionData.error, language));
  const issues = refused?.issues ?? [];
  const busy = useNavigation().state !== "idle";
  const [step, setStep] = useState<JoinStep>("account");
  const accountRef = useRef<HTMLDivElement>(null);
  // A refusal opens the step it's about (once per result).
  const [shown, setShown] = useState<ActionData | undefined>(undefined);
  if (actionData && actionData !== shown) {
    setShown(actionData);
    if (!actionData.keepForm) setStep(stepForIssues(issues.map((i) => i.path)));
  }
  const { asked, failed } = page;
  useLayoutEffect(() => {
    formPage = page;
    return () => {
      formPage = undefined;
    };
  }, [page]);
  // Refused because someone is signed in, then no word of who, or a server error: nothing was made, and it
  // can be tried again.
  const error = actionData?.keepForm && (!asked || failed) ? authMessages.offline : refused?.error;
  const covered = cover !== null;
  // The passwords never wait behind someone else's view. Shown again, the form asks for them on their step.
  useLayoutEffect(() => {
    if (!covered) return;
    for (const input of accountRef.current?.querySelectorAll<HTMLInputElement>('[type="password"]') ?? [])
      input.value = "";
    return () => setStep("account");
  }, [covered]);
  const { revalidate } = useRevalidator();
  // Watched from the refusal (or a server error) on, while the page finds out who is signed in too. A layout
  // effect: in place as soon as the cover shows, so coming back then isn't missed, which would leave the cover up.
  const watching = covered || failed || (busy && !!actionData?.keepForm);
  useLayoutEffect(() => {
    if (!watching) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") void revalidate();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [watching, revalidate]);
  const issue = (path: string) => issues.find((i) => i.path === path)?.message;
  const groupIssues = issues
    .filter((i) => i.path.startsWith("group."))
    .map((i) => ({ ...i, path: i.path.slice("group.".length) }));

  const next = () => {
    const fields = accountRef.current?.querySelectorAll("input") ?? [];
    for (const input of fields) if (!input.reportValidity()) return;
    setStep("recipient");
  };

  return (
    <AuthCard title={cover?.title ?? (step === "account" ? t("join.heading") : t("join.recipientHeading"))}>
      {cover?.body}
      <Form method="post" hidden={covered} onSubmit={submitOnce} className="space-y-1" data-join-form={step}>
        <div ref={accountRef} hidden={step !== "account"} data-join-step="account">
          <p className="text-sm">{t("join.accountIntro")}</p>
          <Field kind="input" label={t("form.name")} required>
            {(control) => <input {...control} name="name" autoComplete="name" maxLength={100} required />}
          </Field>
          <Field kind="input" label={t("form.email")} required error={issue("email")}>
            {(control) => <input {...control} type="email" name="email" autoComplete="username" required />}
          </Field>
          <Field
            kind="input"
            label={t("form.password")}
            required
            help={t("form.passwordHelp", { min: MIN_PASSWORD_LENGTH })}
            error={issue("password")}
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
          <p className="text-muted mt-2 text-sm" data-contact-note="">
            {t("form.contactNote")}
          </p>
        </div>
        <div hidden={step !== "recipient"} data-join-step="recipient">
          <NewGroupFields issues={groupIssues} />
          <CheckField
            className="mt-3 text-sm"
            name="legal"
            required={step === "recipient"}
            nativeRequired
            error={issue("legal")}
            data-legal-box=""
            label={<LegalAgreement />}
          />
        </div>
        {error && <ErrorMessage>{error}</ErrorMessage>}
        {step === "account" ? (
          <Button variant="primary" block className="mt-2" onClick={next}>
            {t("join.continue")}
          </Button>
        ) : (
          <div className="mt-2 flex gap-2">
            <Button onClick={() => setStep("account")} disabled={busy}>
              {t("join.back")}
            </Button>
            <Button
              type="submit"
              variant="primary"
              className="grow"
              busy={busy}
              busyLabel={t("join.creating")}
            >
              {t("join.create")}
            </Button>
          </div>
        )}
      </Form>
      <p className="text-center text-sm" hidden={covered}>
        <RichText
          of={joining}
          k="form.haveAccount"
          parts={{ signIn: <Link to={accountUrls.signIn()} className={LINK} /> }}
        />
      </p>
    </AuthCard>
  );
}

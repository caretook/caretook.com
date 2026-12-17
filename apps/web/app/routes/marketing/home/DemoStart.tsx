import type { ReactNode } from "react";
import type { ActionFunctionArgs } from "react-router";
import type { CallRefusal } from "../../account/callRefusal";

import { parseLanguage } from "@caretook/data/language";
import { useState } from "react";
import { Form, useActionData, useNavigation } from "react-router";
import { Button, CheckField, Field, Notice } from "~/components/ui/plain";
import { useSubmitOnce } from "~/lib/auth/useSubmitOnce";
import { formString } from "~/lib/core/form";
import { rpc } from "~/lib/core/rpc";
import { keepTickedAtStart } from "~/lib/marketing/demoWaitlistRecord";
// The account pages' card and their refusals, across route folders: one look and one say for every sign-up form.
import { AuthCard, ErrorMessage, StatusMessage } from "../../account/AuthCard";
import { callRefusal, refusalIn } from "../../account/callRefusal";
import { usePageText, useSiteLanguage } from "../site/language";
import { homeContent } from "./content";
import { homeContentEs } from "./content.es";

// The demo build's start page (APP_ENV=demo), in place of the marketing home: the account card with the
// join page's email field and an unticked waitlist box (no acceptance box: a visitor gives only an address), submitted once
// to `demo.start` with the page's language (the emailed link's), then "check your inbox" naming the
// address. Errors read as the join page's do, in the page's language (`/es`), whatever the device's.
// The demo's /sign-in shows it too, in place of the password form (a visitor has no password, and after
// a reset no account), with why they're there.

export type DemoStartData = { sentTo: string } | { refusal: CallRefusal };

/** The form's `intent`, which tells it from the two-factor step's on /sign-in. */
export const DEMO_START = "demo-start";

export const demoStartAction = async ({ request }: Pick<ActionFunctionArgs, "request">) =>
  sendDemoStart(await request.formData());

export async function sendDemoStart(form: FormData): Promise<DemoStartData> {
  const email = formString(form, "email").trim();
  const language = parseLanguage(formString(form, "language")) ?? undefined;
  const joinWaitlist = form.get("joinWaitlist") === "on";
  try {
    const answer = await rpc.demo.start({ email, joinWaitlist, ...(language ? { language } : {}) });
    // The app then never asks them to join (`useDemoWaitlistNudge`). On the literal, though only the demo
    // shows this form: every build has this chunk, and the import would split a shared one the app loads.
    if (import.meta.env.DEMO_BUILD && joinWaitlist) keepTickedAtStart();
    return { sentTo: answer.email };
  } catch (e) {
    // Offline, fetch rejects with a TypeError (`lib/sync`'s `isNetworkError`, which marketing pages don't import).
    return { refusal: e instanceof TypeError ? { said: "offline" } : callRefusal(e) };
  }
}

export function DemoStart({
  framed = true,
  ended = false,
  children,
}: {
  /** Inside the site's frame (off: /sign-in, where the card brings its own). */
  framed?: boolean;
  /** Say that the session ended or the demo was cleared. */
  ended?: boolean;
  /** Another message above the form. */
  children?: ReactNode;
}) {
  const language = useSiteLanguage();
  const words = (language === "es" ? homeContentEs : homeContent).demoStart;
  // Its error words come from the shared text, which an English device has only in English.
  usePageText(language);
  const submitOnce = useSubmitOnce();
  const busy = useNavigation().state !== "idle";
  const result = useActionData<DemoStartData>();
  const [email, setEmail] = useState("");

  if (result && "sentTo" in result) {
    return (
      <AuthCard framed={framed} title={words.sentHeading}>
        <StatusMessage>{words.sent(result.sentTo)}</StatusMessage>
      </AuthCard>
    );
  }
  const refused = result && "refusal" in result ? refusalIn(result.refusal, language) : undefined;
  return (
    <AuthCard framed={framed} title={words.title}>
      {ended && <Notice tone="warning">{words.ended}</Notice>}
      {children}
      <p className="text-sm">{words.intro}</p>
      <Form method="post" onSubmit={submitOnce} className="space-y-1">
        <input type="hidden" name="intent" value={DEMO_START} />
        <input type="hidden" name="language" value={language} />
        <Field
          kind="input"
          label={words.email}
          required
          error={refused?.issues.find((i) => i.path === "email")?.message}
        >
          {(control) => (
            <input
              {...control}
              type="email"
              name="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          )}
        </Field>
        <CheckField name="joinWaitlist" label={words.joinWaitlist} className="pt-1" />
        {refused?.error && <ErrorMessage>{refused.error}</ErrorMessage>}
        <Button
          type="submit"
          variant="primary"
          block
          className="mt-2"
          disabled={!email.trim()}
          busy={busy}
          busyLabel={words.sending}
        >
          {words.submit}
        </Button>
      </Form>
      {/* Plain text, not a live region: it's there from the start, and /sign-in's own message is the status. */}
      <Notice tone="warning" role="none">
        {words.warning}
      </Notice>
    </AuthCard>
  );
}

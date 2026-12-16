import type { ActionFunctionArgs } from "react-router";
import type { CallRefusal } from "../../account/callRefusal";

import { parseLanguage } from "@caretook/data/language";
import { useState } from "react";
import { Form, useActionData, useNavigation } from "react-router";
import { Button, CheckField, Field } from "~/components/ui/plain";
import { useSubmitOnce } from "~/lib/auth/useSubmitOnce";
import { formString } from "~/lib/core/form";
import { rpc } from "~/lib/core/rpc";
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

type ActionData = { sentTo: string } | { refusal: CallRefusal };

export async function demoStartAction({ request }: Pick<ActionFunctionArgs, "request">): Promise<ActionData> {
  const form = await request.formData();
  const email = formString(form, "email").trim();
  const language = parseLanguage(formString(form, "language")) ?? undefined;
  const joinWaitlist = form.get("joinWaitlist") === "on";
  try {
    const answer = await rpc.demo.start({ email, joinWaitlist, ...(language ? { language } : {}) });
    return { sentTo: answer.email };
  } catch (e) {
    // Offline, fetch rejects with a TypeError (`lib/sync`'s `isNetworkError`, which marketing pages don't import).
    return { refusal: e instanceof TypeError ? { said: "offline" } : callRefusal(e) };
  }
}

export function DemoStart() {
  const language = useSiteLanguage();
  const words = (language === "es" ? homeContentEs : homeContent).demoStart;
  // Its error words come from the shared text, which an English device has only in English.
  usePageText(language);
  const submitOnce = useSubmitOnce();
  const busy = useNavigation().state !== "idle";
  const result = useActionData<ActionData>();
  const [email, setEmail] = useState("");

  if (result && "sentTo" in result) {
    return (
      <AuthCard framed title={words.sentHeading}>
        <StatusMessage>{words.sent(result.sentTo)}</StatusMessage>
      </AuthCard>
    );
  }
  const refused = result && "refusal" in result ? refusalIn(result.refusal, language) : undefined;
  return (
    <AuthCard framed title={words.title}>
      <p className="text-sm">{words.intro}</p>
      <Form method="post" onSubmit={submitOnce} className="space-y-1">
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
    </AuthCard>
  );
}

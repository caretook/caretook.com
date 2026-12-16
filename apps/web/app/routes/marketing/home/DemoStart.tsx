import type { ActionFunctionArgs } from "react-router";

import { joining } from "@caretook/data/i18n";
import { parseLanguage } from "@caretook/data/language";
import { ORPCError } from "@orpc/client";
import { useState } from "react";
import { Form, useActionData, useNavigation } from "react-router";
import { Button, Field } from "~/components/ui/plain";
import { toActionResult } from "~/lib/core/api";
import { authMessages } from "~/lib/auth/authMessages";
import { useSubmitOnce } from "~/lib/auth/useSubmitOnce";
import { formString } from "~/lib/core/form";
import { rpc } from "~/lib/core/rpc";
import { textOf } from "~/lib/i18n/text";
// The account pages' card, across route folders: one look for every sign-up form.
import { AuthCard, ErrorMessage, StatusMessage } from "../../account/AuthCard";
import { useSiteLanguage } from "../site/language";
import { homeContent } from "./content";
import { homeContentEs } from "./content.es";

// The demo build's start page (APP_ENV=demo), in place of the marketing home: the account card with the
// join page's email field alone (no acceptance box: a visitor gives only an address), submitted once
// to `demo.start` with the page's language (the emailed link's), then "check your inbox" naming the
// address. Errors read as the join page's do.

type ActionData = { sentTo: string } | { error: string; issues: { path: string; message: string }[] };

export async function demoStartAction({ request }: Pick<ActionFunctionArgs, "request">): Promise<ActionData> {
  const form = await request.formData();
  const email = formString(form, "email").trim();
  const language = parseLanguage(formString(form, "language")) ?? undefined;
  try {
    const answer = await rpc.demo.start({ email, ...(language ? { language } : {}) });
    return { sentTo: answer.email };
  } catch (e) {
    // Offline, fetch rejects with a TypeError (`lib/sync`'s `isNetworkError`, which marketing pages don't import).
    if (e instanceof TypeError) return { error: authMessages.offline, issues: [] };
    if (e instanceof ORPCError && e.code === "TOO_MANY_REQUESTS")
      return { error: authMessages.tooManyTries, issues: [] };
    const result = toActionResult(e);
    if (result.ok) throw e;
    return {
      error: result.issues.length ? textOf(joining)("form.checkForm") : result.error,
      issues: result.issues,
    };
  }
}

export function DemoStart() {
  const language = useSiteLanguage();
  const words = (language === "es" ? homeContentEs : homeContent).demoStart;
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
  const refused = result && "error" in result ? result : undefined;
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

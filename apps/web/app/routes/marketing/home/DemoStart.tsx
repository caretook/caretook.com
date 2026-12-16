import type { ActionFunctionArgs } from "react-router";

import { ORPCError } from "@orpc/client";
import { useState } from "react";
import { Form, useActionData, useNavigation } from "react-router";
import { Button, Field } from "~/components/ui/plain";
import { toActionResult } from "~/lib/core/api";
import { authMessages } from "~/lib/auth/authMessages";
import { useSubmitOnce } from "~/lib/auth/useSubmitOnce";
import { formString } from "~/lib/core/form";
import { rpc } from "~/lib/core/rpc";
import { isNetworkError } from "~/lib/sync/networkError";
import { AuthCard, ErrorMessage, StatusMessage } from "../../account/AuthCard";
import { useSiteLanguage } from "../site/language";
import { homeContent } from "./content";
import { homeContentEs } from "./content.es";

// The demo build's start page (APP_ENV=demo), in place of the marketing home: the account card with the
// join page's email field alone (no acceptance box: a visitor gives only an address), submitted once
// to `demo.start`, then "check your inbox" naming the address. Errors read as the join page's do.

type ActionData = { sentTo: string } | { error: string };

export async function demoStartAction({ request }: Pick<ActionFunctionArgs, "request">): Promise<ActionData> {
  const email = formString(await request.formData(), "email").trim();
  try {
    const answer = await rpc.demo.start({ email });
    return { sentTo: answer.email };
  } catch (e) {
    if (isNetworkError(e)) return { error: authMessages.offline };
    if (e instanceof ORPCError && e.code === "TOO_MANY_REQUESTS") return { error: authMessages.tooManyTries };
    const result = toActionResult(e);
    if (result.ok) throw e;
    return { error: result.error };
  }
}

export function DemoStart() {
  const words = (useSiteLanguage() === "es" ? homeContentEs : homeContent).demoStart;
  const submitOnce = useSubmitOnce();
  const busy = useNavigation().state !== "idle";
  const result = useActionData<ActionData>();
  const [email, setEmail] = useState("");

  if (result && "sentTo" in result) {
    return (
      <AuthCard framed title={words.sentHeading}>
        <StatusMessage>{words.sent.replace("{address}", result.sentTo)}</StatusMessage>
      </AuthCard>
    );
  }
  return (
    <AuthCard framed title={words.title}>
      <p className="text-sm">{words.intro}</p>
      <Form method="post" onSubmit={submitOnce} className="space-y-1" data-demo-start="">
        <Field kind="input" label={words.email} required>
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
        {result && "error" in result && <ErrorMessage>{result.error}</ErrorMessage>}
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

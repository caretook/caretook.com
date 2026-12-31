import type { Route } from "./+types/route";

import { joining } from "@caretook/data/i18n";
import { Form, Link, redirect, useNavigation } from "react-router";
import { Button, Field, LINK } from "~/components/ui/plain";
import { accountUrls } from "~/lib/auth/accountUrls";
import { useSubmitOnce } from "~/lib/auth/useSubmitOnce";
import { formString } from "~/lib/core/form";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { AuthCard, ErrorMessage } from "../../AuthCard";

// Shared by web + native: client-only. A page to type a staff access code
// into; it opens that code's own page (`/join/:code`), which checks it.

export const meta = () => [{ title: textOf(joining)("join.title") }, { name: "robots", content: "noindex" }];

// Loads nothing, but keeps the form out of the server's HTML: pressed before hydration, it would POST to no action.
export const clientLoader = () => null;

type ActionData = { error: string };

export async function clientAction({ request }: Route.ClientActionArgs): Promise<ActionData | Response> {
  const code = formString(await request.formData(), "code").trim();
  if (!code) return { error: textOf(joining)("join.closed.notFound.title") };
  return redirect(accountUrls.join(code));
}

export default function JoinCode({ actionData }: Route.ComponentProps) {
  const t = useText(joining);
  const busy = useNavigation().state !== "idle";
  const submitOnce = useSubmitOnce();
  return (
    <AuthCard title={t("join.code.heading")}>
      <p className="text-sm">{t("join.code.intro")}</p>
      <Form method="post" onSubmit={submitOnce} className="space-y-1">
        <Field kind="input" label={t("join.code.label")} required>
          {(control) => (
            <input
              {...control}
              type="text"
              name="code"
              autoComplete="off"
              autoCapitalize="characters"
              required
            />
          )}
        </Field>
        {actionData?.error && <ErrorMessage>{actionData.error}</ErrorMessage>}
        <Button type="submit" variant="primary" block className="mt-2" busy={busy}>
          {t("join.continue")}
        </Button>
      </Form>
      {/* The website's header has it; the app has no header here. */}
      {import.meta.env.BUILD_TARGET === "native" && (
        <p className="text-center text-sm">
          <Link to={accountUrls.signIn()} className={`${LINK} inline-flex min-h-11 items-center`}>
            {t("form.backToSignIn")}
          </Link>
        </p>
      )}
    </AuthCard>
  );
}

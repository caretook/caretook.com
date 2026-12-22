import type { Route } from "./+types/route";

import { joining } from "@caretook/data/i18n";
import { useRef } from "react";
import { Button } from "~/components/ui/plain";
import { accountUrls } from "~/lib/auth/accountUrls";
import { safeRedirect } from "~/lib/core/redirect";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { AuthCard } from "../AuthCard";

// Web only (emailed links open the site, and the CSP's `form-action 'self'`
// would refuse the native app's form to another origin): client-only. Where the sign-in email's link (and the
// demo's back link) lands (B-3109): a button, and only its tap goes on to
// Better Auth's `/magic-link/verify`, which uses the one-time token, signs in
// and redirects (to `next`, sign-in's code step with two-factor on, or back to
// sign-in when the link is used or expired). A link preview (Gmail, chat apps)
// fetches the emailed URL but never submits a form, so it leaves the link
// unused. The endpoint is Better Auth's GET, so the form is a GET too: a
// top-level navigation, as opening the old link was, so its cookies and
// redirects work as before.

export const meta = () => [{ title: textOf(joining)("link.title") }, { name: "robots", content: "noindex" }];

// Keeps the token out of the server's HTML: the form appears only in the browser.
export function clientLoader({ request }: Route.ClientLoaderArgs) {
  const params = new URL(request.url).searchParams;
  return { token: params.get("token") ?? "", next: safeRedirect(params.get("next")) };
}

/** Better Auth's endpoint, on this origin. */
const VERIFY = "/api/auth/magic-link/verify";

export default function SignInLink({ loaderData }: Route.ComponentProps) {
  const { token, next } = loaderData;
  const t = useText(joining);
  // One tap, one request: a second, before the page has gone, would find the link used.
  const sent = useRef(false);
  return (
    <AuthCard title={t("link.heading")}>
      <p className="text-sm">{t("link.tap")}</p>
      <form
        method="get"
        action={VERIFY}
        onSubmit={(event) => {
          if (sent.current) event.preventDefault();
          sent.current = true;
        }}
      >
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="callbackURL" value={next} />
        <input type="hidden" name="errorCallbackURL" value={accountUrls.magicLinkError()} />
        <Button type="submit" variant="primary" block>
          {t("link.continue")}
        </Button>
      </form>
    </AuthCard>
  );
}

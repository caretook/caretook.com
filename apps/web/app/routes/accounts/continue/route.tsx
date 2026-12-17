import type { Route } from "./+types/route";

import { loadAccountContinue, submitAccountContinue } from "~/.server/accounts";
import { auth } from "@caretook/data/i18n";
import { AppContinueTerms } from "./AppContinueTerms";
import { AuthCard } from "../../account/AuthCard";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";

// /accounts/<slug>/continue (web only): the consent step of signing in to a
// registered app. /connect sends the app's signed request here; signed out,
// the person signs in on the app's sign-in page and comes back. With the
// app's current terms accepted, the loader sends them straight on to the app
// with a code; otherwise this page asks the terms (its links, one checkbox),
// in the app's name and logo. Cancel returns them to the app with nothing.

export const meta = () => [
  { title: pageTitle(textOf(auth)("appContinue.title")) },
  { name: "robots", content: "noindex" },
];

export const loader = ({ request, params }: Route.LoaderArgs) =>
  loadAccountContinue(request, params.slug ?? "");

export const action = async ({ request, params }: Route.ActionArgs) =>
  submitAccountContinue(request, params.slug ?? "", await request.formData());

export default function AppContinue({ loaderData, actionData }: Route.ComponentProps) {
  const t = useText(auth);
  if (loaderData.state === "invalid") {
    return (
      <AuthCard title={t("appContinue.invalidTitle")}>
        <p className="text-sm">{t("appContinue.invalid")}</p>
      </AuthCard>
    );
  }
  const { app, userId } = loaderData;
  return (
    <AuthCard title={t("appContinue.heading", { app: app.name })} app={app}>
      {/* Keyed by user: what one ticked is never another's. */}
      <AppContinueTerms key={userId} userId={userId} app={app} error={actionData?.error} />
    </AuthCard>
  );
}

import type { Route } from "./+types/route";

import { common } from "@caretook/data/i18n";
import { loadSettings } from "~/lib/app-shell/me";
import { sessionContext } from "~/lib/auth/session";
import { textOf } from "~/lib/i18n/text";
import { LanguageChoice } from "./LanguageChoice";

// `/app/settings/language`. Shared by web + native: client-only data.

export const meta = () => [{ title: `${textOf(common)("language.label")} · Settings · Caretook` }];

export async function clientLoader({ request, context }: Route.ClientLoaderArgs) {
  const { user } = context.get(sessionContext);
  return { userId: user.id, ...(await loadSettings(request, user.id)) };
}

export default function LanguageSettings({ loaderData }: Route.ComponentProps) {
  const { userId, ...settings } = loaderData;
  return <LanguageChoice userId={userId} settings={settings} />;
}

import type { Language } from "@caretook/data/language";

import { useRouteLoaderData } from "react-router";

/** `SUPPORT_PAYMENT_LINK` as the site uses it: trimmed, `null` when there is none. */
export const readSupportLink = (value: string | undefined): string | null => value?.trim() || null;

/** The `marketing` layout's support link; `null` when unset or outside the site's frame. */
export const useSupportLink = (): string | null =>
  useRouteLoaderData<{ supportLink: string | null }>("marketing")?.supportLink ?? null;

/** The link for a page in `language`: Stripe's page in Spanish for Spanish, any query kept. */
export const supportLinkFor = (link: string, language: Language): string => {
  if (language !== "es") return link;
  const url = new URL(link);
  url.searchParams.set("locale", "es");
  return url.toString();
};

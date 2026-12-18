import type { Language } from "@caretook/data/language";

import { useRouteLoaderData } from "react-router";

// Loaders read the link on every request: a malformed value is reported once per process.
let warnedMalformed = false;

/**
 * `SUPPORT_PAYMENT_LINK` as the site uses it: trimmed, `null` when there is none or it isn't an https URL.
 * A set value that isn't one warns once (never the value itself), so a local `.env` typo isn't silent.
 */
export const readSupportLink = (value: string | undefined): string | null => {
  const link = value?.trim();
  if (!link) return null;
  if (URL.canParse(link) && new URL(link).protocol === "https:") return link;
  if (!warnedMalformed) {
    warnedMalformed = true;
    console.warn("SUPPORT_PAYMENT_LINK is set but isn't an https URL; the Support link is hidden.");
  }
  return null;
};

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

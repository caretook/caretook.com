import type { Language } from "@caretook/data/language";

import { logError } from "@caretook/data";

// The demo's sender: a visitor who ticked "Join the waitlist" on the start page, or pressed the
// app header's button, has their address posted to production's waitlist endpoint with a shared
// secret. It never throws, and the address is never logged (a status or an error class only).

export const DEMO_WAITLIST_URL = "https://caretook.com/api/waitlist/demo";
const TIMEOUT_MS = 5000;

type Options = {
  env?: Record<string, string | undefined>;
  fetch?: typeof fetch;
  url?: string;
};

/**
 * Post `email` to caretook.com's waitlist, with the `language` of the page they joined from when
 * known: whether it took it. With no `DEMO_WAITLIST_SECRET` it sends nothing, and answers false.
 */
export const sendToWaitlist = async (
  email: string,
  language?: Language,
  options: Options = {},
): Promise<boolean> => {
  const secret = (options.env ?? process.env).DEMO_WAITLIST_SECRET?.trim();
  if (!secret) return false;
  try {
    const response = await (options.fetch ?? fetch)(options.url ?? DEMO_WAITLIST_URL, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${secret}` },
      body: JSON.stringify(language ? { email, language } : { email }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) logError("demo: the waitlist refused", { code: `http_${response.status}` });
    return response.ok;
  } catch (e) {
    logError("demo: couldn't reach the waitlist", e);
    return false;
  }
};

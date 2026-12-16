import { logError } from "@caretook/data";

// The demo's sender: a visitor who ticked "Also join the waitlist" has their address posted to
// production's waitlist endpoint with a shared secret. Best effort: it never throws, and the
// address is never logged (a status or an error class only).

export const DEMO_WAITLIST_URL = "https://caretook.com/api/waitlist/demo";
const TIMEOUT_MS = 5000;

type Options = {
  env?: Record<string, string | undefined>;
  fetch?: typeof fetch;
  url?: string;
};

/** Post `email` to caretook.com's waitlist. With no `DEMO_WAITLIST_SECRET` it does nothing. */
export const sendToWaitlist = async (email: string, options: Options = {}): Promise<void> => {
  const secret = (options.env ?? process.env).DEMO_WAITLIST_SECRET?.trim();
  if (!secret) return;
  try {
    const response = await (options.fetch ?? fetch)(options.url ?? DEMO_WAITLIST_URL, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${secret}` },
      body: JSON.stringify({ email }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) logError("demo: the waitlist refused", { code: `http_${response.status}` });
  } catch (e) {
    logError("demo: couldn't reach the waitlist", e);
  }
};

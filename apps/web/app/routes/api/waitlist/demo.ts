import type { Route } from "./+types/demo";

import { isDemoEnv } from "@caretook/data/deployedEnvs";
import { parseLanguage } from "@caretook/data/language";

import { isError, logError, waitlistService } from "~/.server/data";
import { hasCronSecret } from "~/.server/notifications";

// The demo site's waitlist join (web only). demo.caretook.com's server calls it
// with `POST`, `Authorization: Bearer $DEMO_WAITLIST_SECRET` and `{ "email": …, "language"?: … }`
// when a visitor ticks "Join the waitlist". It answers 404 on the demo itself.

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

const handleDemoWaitlist = async (request: Request, env: NodeJS.ProcessEnv = process.env) => {
  const secret = env.DEMO_WAITLIST_SECRET?.trim();
  if (!secret) return json({ error: "DEMO_WAITLIST_SECRET is not set" }, 503);
  if (isDemoEnv(env.APP_ENV)) return json({ error: "Not found" }, 404);
  if (!hasCronSecret(request, secret)) return json({ error: "Unauthorized" }, 401);

  const body: unknown = await request.json().catch(() => null);
  const fields =
    typeof body === "object" && body !== null ? (body as { email?: unknown; language?: unknown }) : {};
  const { email } = fields;
  if (typeof email !== "string") return json({ error: "Invalid body" }, 400);
  // The page's language they joined from; one we don't speak is left out.
  const language = parseLanguage(fields.language) ?? undefined;

  const result = await waitlistService.joinFromDemo(email, language);
  if (isError(result)) {
    if (result.code === "publicForms:invalid") return json({ error: "Invalid email" }, 400);
    logError("waitlist: the demo's join failed", result);
    return json({ error: "Join failed" }, 500);
  }
  return json({ ok: true }, 200);
};

export const action = ({ request }: Route.ActionArgs) => handleDemoWaitlist(request);

import type { Route } from "./+types/demo";

import { isDemoEnv } from "@caretook/data/deployedEnvs";

import { isError, logError, waitlistService } from "~/.server/data";
import { hasCronSecret } from "~/.server/notifications";

// The demo site's waitlist join (web only). demo.caretook.com's server calls it
// with `POST`, `Authorization: Bearer $DEMO_WAITLIST_SECRET` and `{ "email": … }`
// when a visitor ticks "Also join the waitlist". It answers 404 on the demo itself.

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

export const handleDemoWaitlist = async (request: Request, env: NodeJS.ProcessEnv = process.env) => {
  const secret = env.DEMO_WAITLIST_SECRET?.trim();
  if (!secret) return json({ error: "DEMO_WAITLIST_SECRET is not set" }, 503);
  if (isDemoEnv(env.APP_ENV)) return json({ error: "Not found" }, 404);
  if (!hasCronSecret(request, secret)) return json({ error: "Unauthorized" }, 401);

  const body: unknown = await request.json().catch(() => null);
  const email = typeof body === "object" && body !== null ? (body as { email?: unknown }).email : undefined;
  if (typeof email !== "string") return json({ error: "Invalid body" }, 400);

  const result = await waitlistService.joinFromDemo(email);
  if (isError(result)) {
    if (result.code === "publicForms:invalid") return json({ error: "Invalid email" }, 400);
    logError("waitlist: the demo's join failed", result);
    return json({ error: "Join failed" }, 500);
  }
  return json({ ok: true }, 200);
};

export const action = ({ request }: Route.ActionArgs) => handleDemoWaitlist(request);

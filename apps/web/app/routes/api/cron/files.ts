import type { Route } from "./+types/files";

import { documentPurgeService, fileStore, isError, logError } from "~/.server/data";
import { hasCronSecret, runCronJob } from "~/.server/notifications";

// The daily files purge (web only): removed files after 30 days, files of
// deleted notes and events, and uploads never confirmed, for good. Vercel
// Cron calls it with GET and `Authorization: Bearer $CRON_SECRET`; POST works too.

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

const handleFilesCron = async (request: Request, env: NodeJS.ProcessEnv = process.env) => {
  const secret = env.CRON_SECRET?.trim();
  if (!secret) return json({ error: "CRON_SECRET is not set" }, 503);
  if (!hasCronSecret(request, secret)) return json({ error: "Unauthorized" }, 401);

  const result = await runCronJob("files", () =>
    documentPurgeService.purge({ now: Date.now(), store: fileStore(env) }),
  );
  if (isError(result)) {
    logError("documents: the files purge failed", result);
    return json({ error: "Purge failed" }, 500);
  }
  return json(result, 200);
};

export const loader = ({ request }: Route.LoaderArgs) => handleFilesCron(request);
export const action = ({ request }: Route.ActionArgs) => handleFilesCron(request);

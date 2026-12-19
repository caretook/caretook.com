import type { AppError } from "@caretook/data";
import type { Language } from "@caretook/data/language";
import type { RateLimiter } from "../rateLimit";

import { clientIpKey, clientIpOf } from "@caretook/auth";
import { isError, logError, pageCountService } from "@caretook/data";
import { isDemoEnv } from "@caretook/data/deployedEnvs";
import { PAGE_SOURCE } from "@caretook/data/domain";
import { z } from "zod";
import { createRateLimiter, memoryStore } from "../rateLimit";

// `POST /api/page-count` (web only): a public page says it was opened, and
// the day's totals go up by one. Anyone can call it. The address and the
// browser's name are read to limit and to leave out bots; neither is written
// to the database or to a log line.

/** Calls one address may make in a minute. */
export const PAGE_COUNT_LIMIT = 60;
const MINUTE_MS = 60_000;

const MAX_BODY_BYTES = 1024;
const MAX_HOST_LENGTH = 253;

// Lowercase labels joined by dots, the last one starting with a letter, so an
// IP address in any of its spellings is no host name.
const HOST_NAME = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const BOT_BROWSER = /bot|crawl|spider|slurp|headless|lighthouse/i;

// `memoryStore` by name, never `defaultStore`: in production that one is
// Postgres, which would write visitors' IP addresses to a table.
const processLimiter = createRateLimiter({
  limit: PAGE_COUNT_LIMIT,
  windowMs: MINUTE_MS,
  store: memoryStore(),
});

const bodySchema = z.strictObject({ path: z.string(), source: z.string() });

export type PageCountOptions = {
  /** The site's page at a path, with its language, or null off the site. */
  pageAt: (path: string) => { id: string; language: Language } | null;
  record?: (view: { page: string; language: string; source: string }) => Promise<null | AppError>;
  limiter?: RateLimiter;
  env?: Record<string, string | undefined>;
};

const answer = (status: number) => new Response(null, { status, headers: { "cache-control": "no-store" } });

const isSource = (source: string) =>
  source === PAGE_SOURCE.none ||
  source === PAGE_SOURCE.unknown ||
  (source.length <= MAX_HOST_LENGTH && HOST_NAME.test(source));

/** The body as `{ path, source }`, or null for anything else. */
const readBody = async (request: Request) => {
  try {
    const text = await request.text();
    if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) return null;
    return bodySchema.safeParse(JSON.parse(text)).data ?? null;
  } catch {
    return null;
  }
};

export const handlePageCount = async (
  request: Request,
  { pageAt, record = pageCountService.record, limiter = processLimiter, env = process.env }: PageCountOptions,
): Promise<Response> => {
  if (isDemoEnv(env.APP_ENV)) return answer(404);

  const site = request.headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin") return answer(403);

  const ip = clientIpKey(clientIpOf(request.headers, env), "api/page-count", env);
  if (ip === null) return answer(400);
  if (!(await limiter.hit(ip))) return answer(429);

  const body = await readBody(request);
  const page = body && pageAt(body.path);
  if (!body || !page || !isSource(body.source)) return answer(400);

  const browser = request.headers.get("user-agent");
  if (!browser || BOT_BROWSER.test(browser)) return answer(204);

  const result = await record({ page: page.id, language: page.language, source: body.source });
  if (isError(result)) {
    logError("page count: couldn't count a view", result, { procedure: "api/page-count" });
    return answer(500);
  }
  return answer(204);
};

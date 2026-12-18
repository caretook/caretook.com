import type { Route } from "./+types/route";
import type { RouteManifest } from "~/lib/app-shell/preloadRoutes";

import { redirect } from "react-router";
import { settingsKnown, startSettings, termsOwed } from "~/lib/app-shell/me";
import { landingChunks } from "~/lib/app-shell/preloadRoutes";
import { accountUrls } from "~/lib/auth/accountUrls";
import { sessionContext } from "~/lib/auth/session";

/**
 * Whether `/agree`'s code loads on this page: each chunk the route manifest
 * lists for it, imported (the router's own load then comes from the browser's
 * module cache). The service worker precaches every chunk, but a page it
 * doesn't control (opened before it took over, or in a browser without one)
 * fetches them, which fails offline; the router then reloads the page, and
 * offline that's the browser's error page or the gate's redirect once more.
 * True without a route manifest (none outside a build).
 */
const agreeLoads = async (): Promise<boolean> => {
  const manifest = (globalThis as { __reactRouterManifest?: RouteManifest }).__reactRouterManifest;
  if (!manifest?.routes) return true;
  const chunks = landingChunks(manifest, [accountUrls.agree()]);
  try {
    await Promise.all(chunks.map((chunk) => import(/* @vite-ignore */ chunk)));
    return true;
  } catch {
    return false;
  }
};

/**
 * The /app middleware after the session check: starts the settings fetch on
 * a new device, so it runs while the screen's routes load (B-958), and sends
 * someone who owes Caretook's terms to `/agree`, with the page's own address
 * to come back to. When this device knows their settings, at once, before
 * any loader; when it doesn't, once the screen's loaders are done and the
 * first settings answer is in (or `NETWORK_ANSWER_MS` has passed: with no
 * answer the page opens), before anything renders. When `/agree`'s code
 * can't load (offline, not cached), the page opens as it does with no
 * answer, and the server still refuses what it refuses.
 */
export const termsGate: Route.ClientMiddlewareFunction = async ({ request, context }, next) => {
  const { user } = context.get(sessionContext);
  const known = settingsKnown(user.id);
  startSettings(request, user.id);
  const { pathname, search } = new URL(request.url);
  const sendToAgree = async () => (await termsOwed(user.id)) && (await agreeLoads());
  const agree = () => redirect(accountUrls.agree(pathname + search));
  if (known && (await sendToAgree())) throw agree();
  const results = await next();
  if (!known && (await sendToAgree())) throw agree();
  return results;
};

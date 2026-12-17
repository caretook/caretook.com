import type { Route } from "./+types/route";

import { redirect } from "react-router";
import { settingsKnown, startSettings, termsOwed } from "~/lib/app-shell/me";
import { accountUrls } from "~/lib/auth/accountUrls";
import { sessionContext } from "~/lib/auth/session";

/**
 * The /app middleware after the session check: starts the settings fetch on
 * a new device, so it runs while the screen's routes load (B-958), and sends
 * someone who owes Caretook's terms to `/agree`, with the page's own address
 * to come back to. When this device knows their settings, at once, before
 * any loader; when it doesn't, once the screen's loaders are done and the
 * first settings answer is in (or `NETWORK_ANSWER_MS` has passed: with no
 * answer the page opens), before anything renders.
 */
export const termsGate: Route.ClientMiddlewareFunction = async ({ request, context }, next) => {
  const { user } = context.get(sessionContext);
  const known = settingsKnown(user.id);
  startSettings(request, user.id);
  const { pathname, search } = new URL(request.url);
  const agree = () => redirect(accountUrls.agree(pathname + search));
  if (known && (await termsOwed(user.id))) throw agree();
  const results = await next();
  if (!known && (await termsOwed(user.id))) throw agree();
  return results;
};

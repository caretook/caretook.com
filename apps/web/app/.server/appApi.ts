// The web app's door to the apps' API (server only; see data.ts for why
// .server/): /api/v1/*, which registered apps call server to server with a
// person's access token. The work is in @caretook/api's apps/v1 module.
import { createAppApiHandler } from "@caretook/api";
import { clientIpOf, getAuthConfig, LOCAL_AUTH_ORIGIN, validateAppToken } from "@caretook/auth";

let handle: ReturnType<typeof createAppApiHandler> | undefined;

/** Our public origin (BETTER_AUTH_URL, which deploys keep equal to APP_URL). */
const origin = () => (getAuthConfig().baseURL ?? LOCAL_AUTH_ORIGIN).replace(/\/$/, "");

export const handleAppApiRequest = (request: Request) => {
  handle ??= createAppApiHandler({ validate: validateAppToken(), origin: origin() });
  // The client IP is for the limit only (never stored).
  return handle(request, { clientIp: clientIpOf(request.headers) });
};

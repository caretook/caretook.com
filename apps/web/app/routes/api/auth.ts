import type { Route } from "./+types/auth";

import { allowedOrigins, getAuth, withAuthCors, withConnectorAuthorizePage } from "~/.server/auth";

// Better Auth's endpoints (/api/auth/*). Web only: the native app calls the
// deployed web server's copy, across origins (withAuthCors: the app's origins
// only, with its bearer token exposed). A browser sent to a connector's
// authorize link that can't be used gets a page, not the plugin's error (B-188).
const handle = withAuthCors(
  (request: Request) => withConnectorAuthorizePage((r) => getAuth().handler(r))(request),
  () => allowedOrigins(),
);

export const loader = ({ request }: Route.LoaderArgs) => handle(request);
export const action = ({ request }: Route.ActionArgs) => handle(request);

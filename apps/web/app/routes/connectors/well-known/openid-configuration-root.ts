import type { Route } from "./+types/openid-configuration-root";

import { openIdConfiguration } from "~/.server/connectors";

// OpenID Connect's discovery document (web only), from Better Auth's OAuth
// plugin, which serves it under its issuer (/api/auth); here at the root too,
// for clients that look there.
export const loader = ({ request }: Route.LoaderArgs) => openIdConfiguration(request);

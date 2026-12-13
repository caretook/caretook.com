import type { Route } from "./+types/health";

import { handleHealthCheck } from "~/.server/notifications";

// The health check (web only): the production watch calls it with GET and
// `Authorization: Bearer $HEALTH_SECRET`, its own secret, never CRON_SECRET.
// It answers the names of failing checks only.
export const loader = ({ request }: Route.LoaderArgs) => handleHealthCheck(request);

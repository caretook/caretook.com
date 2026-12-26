import { type RouteConfigEntry, route } from "@react-router/dev/routes";

// The old welcome page's address (app-shell): it opens the timeline.
export const welcomeRoutes: RouteConfigEntry[] = [route("welcome", "routes/app/groups/welcome/route.tsx")];

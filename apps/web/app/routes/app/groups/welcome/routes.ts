import { type RouteConfigEntry, route } from "@react-router/dev/routes";

// An invited member's pages (app-shell): the welcome, with how to install the app on a device that can.
export const welcomeRoutes: RouteConfigEntry[] = [route("welcome", "routes/app/groups/welcome/route.tsx")];

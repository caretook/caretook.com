import { type RouteConfigEntry, route } from "@react-router/dev/routes";

// An invited member's pages (app-shell): the welcome, then Jot to try for roles that log, then how to install the app.
export const welcomeRoutes: RouteConfigEntry[] = [
  route("welcome", "routes/app/groups/welcome/route.tsx"),
  route("welcome/jot", "routes/app/groups/welcome/jot/route.tsx"),
  route("welcome/install", "routes/app/groups/welcome/install/route.tsx"),
];

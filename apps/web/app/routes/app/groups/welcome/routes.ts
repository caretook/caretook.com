import { type RouteConfigEntry, route } from "@react-router/dev/routes";

// An invited member's pages (app-shell): the welcome, then Jot to try for roles that log.
export const welcomeRoutes: RouteConfigEntry[] = [
  route("welcome", "routes/app/groups/welcome/route.tsx"),
  route("welcome/jot", "routes/app/groups/welcome/jot/route.tsx"),
];

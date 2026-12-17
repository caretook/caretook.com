import { type RouteConfigEntry, route } from "@react-router/dev/routes";

// Apps' pages (web only): an app's logo, served from the same origin.
export const accountRoutes: RouteConfigEntry[] = [
  route("accounts/:slug/logo", "routes/accounts/logo/route.ts"),
];

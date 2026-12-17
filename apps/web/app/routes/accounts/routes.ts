import { type RouteConfigEntry, route } from "@react-router/dev/routes";

// Apps' pages (web only): an app's logo, served from the same origin, and the
// consent step of signing in to it (its terms, when not yet accepted).
export const accountRoutes: RouteConfigEntry[] = [
  route("accounts/:slug/logo", "routes/accounts/logo/route.ts"),
  route("accounts/:slug/continue", "routes/accounts/continue/route.tsx"),
];

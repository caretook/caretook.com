import { type RouteConfigEntry, route } from "@react-router/dev/routes";

// Apps' pages (web only): an app's logo, served from the same origin; the
// consent step of signing in to it (its terms, when not yet accepted); and
// the sign-up page its email invites open; and the page its admins send
// those invites from; and the page that turns an app on or off for the care
// groups a person manages.
export const accountRoutes: RouteConfigEntry[] = [
  route("accounts/:slug/logo", "routes/accounts/logo/route.ts"),
  route("accounts/:slug/continue", "routes/accounts/continue/route.tsx"),
  route("accounts/:slug/invite/:token", "routes/accounts/invite/route.tsx"),
  route("accounts/:slug/invites", "routes/accounts/invites/route.tsx"),
  route("accounts/:slug/groups", "routes/accounts/groups/route.tsx"),
];

import { type RouteConfigEntry, route } from "@react-router/dev/routes";

// A group's setup pages (app-shell): the layout with progress, Next and Later, and a page per
// step, then how to install the app. Each of those is a static child, so it wins over `:step?`, which sends
// an unknown or missing step (`jot` too) to the first.
export const setupRoutes: RouteConfigEntry[] = [
  route("setup", "routes/app/groups/setup/layout/route.tsx", [
    route("contacts", "routes/app/groups/setup/providers/route.tsx"),
    // The step's address from before the list was called Contacts: a redirect, not the first step.
    route("providers", "routes/app/groups/providers/old/route.tsx", { id: "old-setup-providers" }),
    route("profile", "routes/app/groups/setup/profile/route.tsx"),
    route("medications", "routes/app/groups/setup/medications/route.tsx"),
    route("period", "routes/app/groups/setup/period/route.tsx"),
    route("install", "routes/app/groups/setup/install/route.tsx"),
    route(":step?", "routes/app/groups/setup/step/route.tsx"),
  ]),
];

import { type RouteConfigEntry, route } from "@react-router/dev/routes";

// A group's setup pages (app-shell): the layout with progress and the foot button, a page per
// step, and the two pages that offer the app on the web. Each of those is a static child, so it wins over
// `:step?`, which sends an unknown or missing step (a step that left setup too) to the first.
export const setupRoutes: RouteConfigEntry[] = [
  route("setup", "routes/app/groups/setup/layout/route.tsx", [
    route("contacts", "routes/app/groups/setup/providers/route.tsx"),
    // The step's address from before the list was called Contacts: a redirect, not the first step.
    route("providers", "routes/app/groups/providers/old/route.tsx", { id: "old-setup-providers" }),
    route("medications", "routes/app/groups/setup/medications/route.tsx"),
    route("app", "routes/app/groups/setup/app/route.tsx"),
    route("app-ready", "routes/app/groups/setup/app/ready/route.tsx"),
    route(":step?", "routes/app/groups/setup/step/route.tsx"),
  ]),
];

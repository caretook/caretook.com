import { type RouteConfigEntry, index, route } from "@react-router/dev/routes";

// A group's settings (care groups; a child of `groups/:groupId`).
export const groupSettingsRoutes: RouteConfigEntry[] = [
  route("settings", "routes/app/groups/settings/layout/route.tsx", [
    index("routes/app/groups/settings/index/route.tsx"),
    route("details", "routes/app/groups/settings/details/route.tsx"),
    route("members", "routes/app/groups/settings/members/route.tsx"),
    // Members' own AI assistants (connectors): the owners' switch and the group's connections.
    route("assistants", "routes/app/groups/settings/assistants/route.tsx"),
    // Calendar & reminders (calendars): each member's own reminders, feed, Google and details.
    route("calendar", "routes/app/groups/settings/calendar/route.tsx"),
    // The group's tags: rename, recolor, delete.
    route("tags", "routes/app/groups/settings/tags/route.tsx"),
    // The group's symptom catalog: entry counts, archive and unarchive.
    route("symptoms", "routes/app/groups/settings/symptoms/route.tsx"),
    // The roles people take on an event: built in or added, hidden, how often used.
    route("roles", "routes/app/groups/settings/roles/route.tsx"),
    // What this member did on this device in the last 30 minutes, with Undo.
    route("recent", "routes/app/groups/settings/recent/route.tsx"),
  ]),
];

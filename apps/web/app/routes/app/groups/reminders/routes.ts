import { type RouteConfigEntry, route } from "@react-router/dev/routes";

// The easy roles' own reminders (calendars): other roles have them in group settings.
export const reminderRoutes: RouteConfigEntry[] = [
  route("reminders", "routes/app/groups/reminders/route.tsx"),
];

import { type RouteConfigEntry, route } from "@react-router/dev/routes";

// What you can tell Jot: the cheat sheet, and every word it knows.
export const jotRoutes: RouteConfigEntry[] = [
  route("jot", "routes/app/groups/jot/route.tsx"),
  route("jot/words", "routes/app/groups/jot/words/route.tsx"),
];

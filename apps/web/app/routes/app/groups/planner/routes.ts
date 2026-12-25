import { type RouteConfigEntry, route } from "@react-router/dev/routes";

// The Planner section: its Planner tab (appointments, due doses
// and dated todos still to come) and its Tags tab (every tag, with its
// items). Its Todos tab is the todos area's route (`todos/routes.ts`).
// `planner/past` only sends old links to the Timeline.
export const plannerRoutes: RouteConfigEntry[] = [
  route("planner", "routes/app/groups/planner/route.tsx"),
  route("planner/past", "routes/app/groups/planner/past/route.tsx"),
  route("planner/tags", "routes/app/groups/planner/tags/route.tsx"),
];

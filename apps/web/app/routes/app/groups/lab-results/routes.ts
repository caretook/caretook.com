import { type RouteConfigEntry, route } from "@react-router/dev/routes";

// One lab test's values by date (`?test=`), from every report in the group.
export const labResultRoutes: RouteConfigEntry[] = [
  route("lab-results", "routes/app/groups/lab-results/route.tsx"),
];

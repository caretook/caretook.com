import { type RouteConfigEntry, route } from "@react-router/dev/routes";

// The group's printable care booklet: one page, every booklet page the member gets; and the page where owners and
// admins choose what its Timeline sheet shows.
export const bookletRoutes: RouteConfigEntry[] = [
  route("booklet", "routes/app/groups/booklet/route.tsx"),
  route("booklet/timeline-sheet", "routes/app/groups/booklet/sheet/route.tsx"),
];

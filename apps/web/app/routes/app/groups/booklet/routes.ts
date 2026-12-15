import { type RouteConfigEntry, route } from "@react-router/dev/routes";

// The group's printable care booklet: one page, every booklet page the member gets.
export const bookletRoutes: RouteConfigEntry[] = [route("booklet", "routes/app/groups/booklet/route.tsx")];

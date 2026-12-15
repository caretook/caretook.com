import { type RouteConfigEntry, route } from "@react-router/dev/routes";

// A note's or event's page (live notes; a child of `groups/:groupId`).
export const entryRoutes: RouteConfigEntry[] = [
  route("entries/:entryId", "routes/app/groups/entry/route.tsx"),
  // One of its files, in a sheet (everyone who sees the entry opens it).
  route("entries/:entryId/files/:documentId", "routes/app/groups/entry/files/view/route.tsx"),
];

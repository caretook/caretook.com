import { type RouteConfigEntry, route } from "@react-router/dev/routes";

// The provider directory and a provider's page (children of `groups/:groupId`).
export const providerRoutes: RouteConfigEntry[] = [
  route("contacts", "routes/app/groups/providers/route.tsx", [
    // Sheets over the directory, which stays mounted underneath.
    route("new", "routes/app/groups/providers/new/route.tsx"),
    route("import", "routes/app/groups/providers/import/route.tsx"),
    route(":providerId/edit", "routes/app/groups/providers/edit/route.tsx"),
  ]),
  route("contacts/:providerId", "routes/app/groups/provider/route.tsx"),
  // A member's page: a contact's, for someone in the group.
  route("people/:userId", "routes/app/groups/person/route.tsx"),
  // One file of its notes.
  route("contacts/:providerId/files/:documentId", "routes/app/groups/provider/files/view/route.tsx"),
  // The addresses from before the list was called Contacts: a redirect.
  route("providers/*", "routes/app/groups/providers/old/route.tsx"),
];

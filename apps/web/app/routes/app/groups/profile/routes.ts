import { type RouteConfigEntry, route } from "@react-router/dev/routes";

// The care recipient's profile (not a section), with its edit sheets over it.
export const profileRoutes: RouteConfigEntry[] = [
  route("profile", "routes/app/groups/profile/route.tsx", [
    route("basics", "routes/app/groups/profile/basics/route.tsx"),
    route("location", "routes/app/groups/profile/location/route.tsx"),
    route("note", "routes/app/groups/profile/note/route.tsx"),
    route("routine", "routes/app/groups/profile/routine/route.tsx"),
    route("contact", "routes/app/groups/profile/contact/route.tsx"),
    route("insurance/new", "routes/app/groups/profile/insurance/new/route.tsx"),
    route("insurance/:planId", "routes/app/groups/profile/insurance/edit/route.tsx"),
    route("emergency", "routes/app/groups/profile/emergency/route.tsx"),
    route("allergies", "routes/app/groups/profile/allergies/route.tsx"),
    route("allergies/new", "routes/app/groups/profile/allergies/new/route.tsx"),
    route("allergies/:allergyId", "routes/app/groups/profile/allergies/edit/route.tsx"),
    // The recipient's conditions (conditions).
    route("conditions/new", "routes/app/groups/profile/conditions/new/route.tsx"),
    route("conditions/:conditionId", "routes/app/groups/profile/conditions/view/route.tsx"),
    route("conditions/:conditionId/edit", "routes/app/groups/profile/conditions/edit/route.tsx"),
    // The recipient's documents (writers add them online).
    route("documents/new", "routes/app/groups/profile/documents/new/route.tsx"),
    route("documents/:documentId", "routes/app/groups/profile/documents/view/route.tsx"),
  ]),
  // The printable emergency sheet: a page of its own, not a sheet over the profile.
  route("profile/print", "routes/app/groups/profile/print/route.tsx"),
];

import type { StaffCapability } from "@caretook/data/schema";

import { adminUrls } from "./adminUrls";

// /admin's sections, in nav order: each with the capability it
// needs, so the nav shows a staff member only what they may open. A section
// whose screens aren't built yet has `built: false` and stays out of the nav;
// the slice that builds it flips that and adds its route. Pure, tested.

export type AdminSection = {
  id: string;
  label: string;
  path: () => string;
  capability: StaffCapability;
  built: boolean;
};

export const ADMIN_SECTIONS: readonly AdminSection[] = [
  {
    id: "users",
    label: "Users",
    path: () => adminUrls.users(),
    capability: "users.read",
    built: true,
  },
  {
    id: "reports",
    label: "Reports",
    path: () => adminUrls.reports(),
    capability: "problemReports.handle",
    built: true,
  },
  {
    id: "groups",
    label: "Groups",
    path: () => adminUrls.groups(),
    capability: "groups.read",
    built: true,
  },
  {
    id: "access-codes",
    label: "Access codes",
    path: () => adminUrls.accessCodes(),
    capability: "accessCodes.write",
    built: true,
  },
  {
    id: "new-group",
    label: "New group",
    path: () => adminUrls.newGroup(),
    capability: "staffGroups.create",
    built: true,
  },
  {
    id: "waitlist",
    label: "Waitlist",
    path: () => adminUrls.waitlist(),
    capability: "waitlist.read",
    built: true,
  },
  {
    id: "audit",
    label: "Audit",
    path: () => adminUrls.audit(),
    capability: "audit.read",
    built: true,
  },
  {
    id: "usage",
    label: "Usage",
    path: () => adminUrls.usage(),
    capability: "usage.read",
    built: true,
  },
  {
    id: "settings",
    label: "Settings",
    path: () => adminUrls.settings(),
    capability: "settings.read",
    built: true,
  },
  {
    id: "suppressions",
    label: "Suppressions",
    path: () => adminUrls.suppressions(),
    capability: "users.read",
    built: true,
  },
  {
    id: "apps",
    label: "Apps",
    path: () => adminUrls.apps(),
    capability: "apps.read",
    built: true,
  },
  {
    id: "notifications",
    label: "Notifications",
    path: () => adminUrls.notifications(),
    capability: "problemReports.handle",
    built: true,
  },
];

/** The sections a staff member with `capabilities` sees, in nav order. */
export const adminSections = (capabilities: readonly StaffCapability[]) =>
  ADMIN_SECTIONS.filter((section) => section.built && capabilities.includes(section.capability));

/** Where /admin opens: the first section they see (null when there's none). */
export const adminStartPath = (capabilities: readonly StaffCapability[]) =>
  adminSections(capabilities)[0]?.path() ?? null;

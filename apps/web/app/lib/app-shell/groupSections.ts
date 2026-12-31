import type { LucideIcon } from "lucide-react";

import { frame } from "@caretook/data/i18n";
import { CalendarCheck, Contact, Pill } from "lucide-react";
import { TimelineIcon } from "~/components/shell/TimelineIcon";
import { appUrls } from "./appUrls";

/**
 * A care group's sections: the destinations of the phone tab bar and the
 * header's section links (`SectionNav`, `TabBar`).
 *
 * **Adding a section** (Medications, Contacts, Assistant…) is one entry at
 * the end of `GROUP_SECTIONS` plus its route in `routes.ts`. Keep it a plain
 * ordered list: the order is the order on screen, and later PRDs append
 * (additive registry rule; never reorder).
 *
 * Two deliberate exceptions: Upcoming and Tasks were merged into Planner,
 * and Tasks' entry was removed; Planner also claims `/todos…` (its Todos tab
 * and a todo's page and sheets). And on the user's word (B-1129) the order
 * is Timeline, Planner, Medications, Contacts.
 */
export type GroupSection = {
  id: string;
  /** Its name in English. The screen shows `frame`'s `sections.<id>`. */
  label: string;
  icon: LucideIcon;
  /** The section's own page. */
  path: (groupId: string) => string;
  /**
   * Whether a group-relative path (`/timeline`, `/entries/abc`) belongs to
   * this section. The first matching section is the active one.
   */
  match: (subpath: string) => boolean;
};

/** True when `subpath` is `segment` itself or anything under it. */
const under = (subpath: string, segment: string) => subpath === segment || subpath.startsWith(`${segment}/`);

/** A section of the registry: its id names its words (`frame`'s `sections`). */
export type FrameSection = GroupSection & { id: "timeline" | "planner" | "medications" | "providers" };

export const GROUP_SECTIONS: readonly FrameSection[] = [
  {
    id: "timeline",
    label: frame.text.sections.timeline,
    icon: TimelineIcon,
    path: (groupId) => appUrls.timeline(groupId),
    // An entry's page is part of the timeline.
    match: (subpath) => under(subpath, "/timeline") || under(subpath, "/entries"),
  },
  {
    id: "planner",
    label: frame.text.sections.planner,
    icon: CalendarCheck,
    path: (groupId) => appUrls.planner(groupId),
    // Its Tags tab, its Todos tab, and a todo's page and sheets.
    match: (subpath) => under(subpath, "/planner") || under(subpath, "/todos"),
  },
  {
    id: "medications",
    label: frame.text.sections.medications,
    icon: Pill,
    path: (groupId) => appUrls.medicationSchedule(groupId),
    match: (subpath) => under(subpath, "/medications"),
  },
  {
    id: "providers",
    label: frame.text.sections.providers,
    icon: Contact,
    path: (groupId) => appUrls.providers(groupId),
    // A member's page, opened from its People list.
    match: (subpath) => under(subpath, "/contacts") || under(subpath, "/people"),
  },
];

/**
 * The part of `pathname` inside the group (`/timeline`, `/entries/abc`, or ""
 * for the group itself), or null when `pathname` isn't in that group.
 */
export function groupSubpath(pathname: string, groupId: string): string | null {
  const base = appUrls.groupHome(groupId);
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (path === base) return "";
  return path.startsWith(`${base}/`) ? path.slice(base.length) : null;
}

/**
 * The section `pathname` is in, and whether it's that section's own page
 * (`aria-current="page"`) or a page inside it (`aria-current="true"`).
 */
export function activeSection(
  pathname: string,
  groupId: string,
  sections: readonly GroupSection[] = GROUP_SECTIONS,
): { section: GroupSection; isPage: boolean } | null {
  const subpath = groupSubpath(pathname, groupId);
  if (subpath === null) return null;
  const section = sections.find((s) => s.match(subpath));
  if (!section) return null;
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return { section, isPage: path === section.path(groupId) };
}

/** The `aria-current` value for `section`'s link on `pathname`. */
export function sectionCurrent(
  section: GroupSection,
  pathname: string,
  groupId: string,
  sections: readonly GroupSection[] = GROUP_SECTIONS,
): "page" | "true" | undefined {
  const active = activeSection(pathname, groupId, sections);
  if (active?.section.id !== section.id) return undefined;
  return active.isPage ? "page" : "true";
}

/**
 * Whether the phone tab bar is hidden: on an entry's page (`/entries/:id`,
 * `/entries/new`), so the editor and the keyboard get the whole screen. Which
 * pages outside the group have a bar is the frame's (`useFrameGroup`).
 */
export function isTabBarHidden(pathname: string, groupId: string): boolean {
  const subpath = groupSubpath(pathname, groupId);
  return subpath !== null && under(subpath, "/entries");
}

/** The `state` of a tab's or section's link, and of a page's way back: Android's Back leaves the app from a page they opened (`backButton.ts`). */
export const TAB_TAP = { tab: true } as const;
export const isTabTap = (state: unknown): boolean =>
  typeof state === "object" && state !== null && "tab" in state && state.tab === true;

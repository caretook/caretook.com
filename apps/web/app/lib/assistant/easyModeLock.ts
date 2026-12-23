import { appUrls } from "../app-shell/appUrls";

// Where a member with an easy role (Easy helper, Easy viewer) may go inside
// their group: the timeline (easy mode's view, and the sheets over it), their
// notes' and events' pages (`entries/…`, new ones too), the Planner's list
// (read-only: not its Past, Todos or Tags tabs), a todo's page and its files' (not the list or its
// sheets), search, a lab test's values (they read the same ones on the
// entries), Jot's two help pages, their reminders and the welcome's three. Every other group route (settings, providers,
// medications, the profile, care periods) sends them to the timeline, but for two with a page of their own to
// go to (`easyRoleRedirect`).
// Account settings and `/app`'s list of groups are outside the group, so they
// stay reachable. Pure, so web:unit tests it; the group route applies it.

const within = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

/** The path itself, or it with a trailing slash. */
const exactly = (pathname: string, path: string) => pathname === path || pathname === `${path}/`;

/** `…/todos/<id>`: one todo's page, or one of its files over it (not the list, `todos/new` or a todo's edit sheet). */
const isTodoPage = (pathname: string, groupId: string) => {
  const todos = `${appUrls.groupHome(groupId)}/todos/`;
  if (!pathname.startsWith(todos)) return false;
  const rest = pathname.slice(todos.length).replace(/\/$/, "");
  return rest !== "new" && /^[^/]+(\/files\/[^/]+)?$/.test(rest);
};

/** True when a member with an easy role may stay on `pathname` in `groupId`. */
export const easyRoleAllows = (groupId: string, pathname: string) =>
  within(pathname, appUrls.timeline(groupId)) ||
  within(pathname, `${appUrls.groupHome(groupId)}/entries`) ||
  exactly(pathname, appUrls.planner(groupId)) ||
  exactly(pathname, appUrls.search(groupId)) ||
  exactly(pathname, `${appUrls.groupHome(groupId)}/lab-results`) ||
  exactly(pathname, appUrls.jotHelp(groupId)) ||
  exactly(pathname, appUrls.jotWords(groupId)) ||
  exactly(pathname, appUrls.reminders(groupId)) ||
  exactly(pathname, appUrls.welcome(groupId)) ||
  isTodoPage(pathname, groupId);

/**
 * Where a member goes instead of `pathname`: when their role is an easy one
 * and the page isn't one they may use, the Planner's list from its Tags tab
 * (the easy roles have no Planner tabs), their reminders from the settings'
 * Calendar & reminders, else the group's timeline; null to stay.
 */
export const easyRoleRedirect = ({
  groupId,
  pathname,
  easyRole,
}: {
  groupId: string;
  pathname: string;
  easyRole: boolean;
}): string | null => {
  if (!easyRole || easyRoleAllows(groupId, pathname)) return null;
  if (exactly(pathname, appUrls.plannerTags(groupId))) return appUrls.planner(groupId);
  if (exactly(pathname, appUrls.calendarSettings(groupId))) return appUrls.reminders(groupId);
  return appUrls.timeline(groupId);
};

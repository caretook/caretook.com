import type { ReactNode } from "react";
import type { MenuEntry, SearchFilterBarProps } from "~/components/ui";

import { planner } from "@caretook/data/i18n";
import { CalendarPlus, ListTodo } from "lucide-react";
import { useLocation } from "react-router";
import { PagePrint } from "~/components/print/controls";
import { PageHeader, SearchFilterBar, TabNav } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { sectionAccent } from "~/lib/app-shell/sectionAccents";
import { listSearch, PLANNER_TODO_STATE, TODO_SHEET_STATE } from "~/lib/todos/todoSheets";
import { plannerReturnState } from "~/lib/appointments/plannerReturn";
import { tabSearch } from "./upcomingFilters";
import { usePlannerOpener } from "./usePlannerOpener";

type PlannerView = "upcoming" | "past" | "tags";

/** Each tab's care booklet sheets (the Todos tab has no view). */
const PRINT_SHEETS = {
  upcoming: ["schedule", "visit-notes"],
  past: ["schedule", "visit-notes"],
  todos: ["todos"],
  tags: [],
} as const satisfies Record<PlannerView | "todos", readonly string[]>;

/**
 * The Planner section's header, the same on its tabs: the "Planner" heading;
 * for writers the header's `+`, a menu named "Add" (Appointment, a draft that
 * picks the time first, `?when=pick`; Todo, the add sheet, which closes back
 * to the tab it was opened from); then the tabs, Upcoming, Past, Todos and
 * Tags (`TabNav`), links that carry the filters each reads (Upcoming: what it
 * shows, the author, who (`?who=`), the tag and the todo view, `?subtasks=`;
 * Past: the author, who, the tag and the view, kept for the way back; Todos:
 * its `?who=`, the tag and the view). Tags carries none of theirs, and from Tags
 * the others start bare: its own filters mean nothing to them.
 *
 * `view` is the Planner list on screen (none on Todos). `bar` is the open
 * tab's search and filter bar (`plannerFilters`, `todos/TodoFilters`): it
 * sits under the tabs and acts on that tab only. `actions` sit in the
 * header beside the `+` (a tab's own view menu), then Print, the tab's
 * booklet sheets (`PRINT_SHEETS`; Tags has none).
 */
export function PlannerHeader({
  view,
  bar,
  actions,
}: {
  view?: PlannerView;
  bar?: SearchFilterBarProps;
  actions?: ReactNode;
}) {
  const { id: groupId, canWrite, easyRole } = useGroup();
  const t = useText(planner);
  const location = useLocation();
  const search = view === "tags" ? "" : location.search;
  const section = sectionAccent("planner", { easy: easyRole });
  const eventOpener = usePlannerOpener(true);
  const upcoming = appUrls.planner(groupId);
  const tabs = [
    {
      label: t("tabs.upcoming"),
      to: appUrls.planner(groupId, tabSearch(search, view === "past" ? "past" : "planner")),
      // Past's path is under this one, so only the exact path counts.
      match: (pathname: string) => pathname.replace(/\/+$/, "") === upcoming,
    },
    { label: t("tabs.past"), to: appUrls.plannerPast(groupId, tabSearch(search, "past")) },
    { label: t("tabs.todos"), to: appUrls.todos(groupId, listSearch(search)) },
    { label: t("tabs.tags"), to: appUrls.plannerTags(groupId) },
  ];
  const add: MenuEntry[] = [
    {
      id: "appointment",
      label: t("add.event"),
      icon: CalendarPlus,
      href: appUrls.newPlannerEntry(groupId, "event"),
      // Its back link returns to the Planner: Upcoming or Past by its time once saved (B-690).
      state: plannerReturnState(eventOpener),
    },
    {
      id: "todo",
      label: t("add.todo"),
      icon: ListTodo,
      // On the Todos tab its chip is kept for the list under the sheet. From
      // Upcoming or Past a save lands on Todos; Cancel goes back to the tab.
      href: appUrls.newTodo(groupId, {}, listSearch(search)),
      state: view ? PLANNER_TODO_STATE : TODO_SHEET_STATE,
    },
  ];

  return (
    <div className="space-y-3">
      <PageHeader
        title={t("title")}
        actions={
          <>
            {actions}
            <PagePrint sheets={PRINT_SHEETS[view ?? "todos"]} />
          </>
        }
        add={canWrite && { label: t("add.label"), items: add }}
        {...section}
      />
      <TabNav label={t("tabs.label")} tabs={tabs} accent={section?.accent} />
      {bar && <SearchFilterBar {...bar} />}
    </div>
  );
}

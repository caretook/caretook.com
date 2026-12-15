import { CalendarDays, List, Printer } from "lucide-react";
import { medicationPages } from "@caretook/data/i18n";
import { useMemo } from "react";
import { PrefetchPageLinks } from "react-router";
import { Menu } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useText } from "~/lib/i18n/useText";

/**
 * The list's Print menu: the medication list, or the weekly bedside chart.
 * Both pages' modules are fetched now, so either opens offline.
 */
export function PrintMenu({ groupId }: { groupId: string }) {
  const t = useText(medicationPages);
  const list = appUrls.medicationsPrint(groupId);
  const week = appUrls.medicationsPrintWeek(groupId);
  const items = useMemo(
    () => [
      {
        id: "list",
        label: t("print.list.label"),
        description: t("print.list.description"),
        icon: List,
        href: list,
      },
      {
        id: "week",
        label: t("print.week.label"),
        description: t("print.week.description"),
        icon: CalendarDays,
        href: week,
      },
    ],
    [list, week, t],
  );
  return (
    <>
      <Menu
        items={items}
        label={t("print.label")}
        menuLabel={t("print.label")}
        variant="ghost"
        size="sm"
        shape="square"
        width="lg"
      >
        <Printer className="size-4" aria-hidden="true" />
      </Menu>
      <PrefetchPageLinks page={list} />
      <PrefetchPageLinks page={week} />
    </>
  );
}

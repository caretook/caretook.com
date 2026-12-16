import { CalendarDays, List } from "lucide-react";
import { medicationPages } from "@caretook/data/i18n";
import { useMemo } from "react";
import { PrefetchPageLinks } from "react-router";
import { PagePrint } from "~/components/print/controls";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useText } from "~/lib/i18n/useText";

/** The care booklet's medication sheets, in its order. */
const MEDICATION_SHEETS = ["medications", "weekly", "schedule", "as-needed-log", "medication-changes"];

/**
 * The header's Print menu (the shared `PagePrint`): the medication list, the
 * weekly bedside chart, or the care booklet with its medication sheets
 * ticked. The two print pages' modules are fetched now, so either opens
 * offline.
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
      <PagePrint sheets={MEDICATION_SHEETS} items={items} />
      <PrefetchPageLinks page={list} />
      <PrefetchPageLinks page={week} />
    </>
  );
}

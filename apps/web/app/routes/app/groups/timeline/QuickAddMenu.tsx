import type { TimelineEntryKind, VitalType } from "@caretook/data/schema";
import type { MenuEntry } from "~/components/ui";
import type { SheetKind } from "~/lib/timeline/urls";

import { labelWords, timelineForms } from "@caretook/data/i18n";
import { entryKind } from "@caretook/data/labels/timeline";
import { vital } from "@caretook/data/labels/vitals";
import { VITAL_TYPES } from "@caretook/data/schema";
import { Plus } from "lucide-react";
import { useLocation, useNavigate } from "react-router";
import { ICON, Menu, PrefetchPage } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { KIND_META } from "~/lib/timeline/entryDisplay";
import { localTimeZone } from "~/lib/core/format";
import { SHEET_LINK_STATE } from "./sheet";
import { dayKeyIn, dayStartAt } from "~/lib/timeline/timelineDays";

/**
 * A day heading's + button ("Add to Today", "Add to Monday, Nov 16"; writers
 * only: `DayHeader` leaves it out for viewers and in easy mode), opening
 * one menu of what can be added: Note, Event, Lab results, Dose, Symptom, Nutrition, then
 * "Vitals", a group that expands in place to each vital type. Notes, events and lab results open
 * their page; doses, symptoms, nutrition and vitals their add sheet over the timeline (which keeps the scroll position
 * and the filters, and carries `SHEET_LINK_STATE`). Today's adds start at
 * now; another day's at 12:00 that day (`dayStartAt`, passed as `?at=`).
 */
export function QuickAddMenu({ groupId, dayKey, label }: { groupId: string; dayKey: string; label: string }) {
  const navigate = useNavigate();
  const t = useText(timelineForms);
  const words = useWords();
  const { search } = useLocation();
  // Worked out when an item is chosen, so today's stays "now" however long the page is open.
  const startAt = () => {
    const now = new Date();
    const timeZone = localTimeZone();
    return dayKey === dayKeyIn(now.toISOString(), timeZone) ? undefined : dayStartAt(dayKey, timeZone, now);
  };
  const toSheet = (to: string) => void navigate(to, { state: SHEET_LINK_STATE, preventScrollReset: true });
  const sheet = (kind: SheetKind, type?: VitalType) =>
    toSheet(appUrls.newSheet(groupId, kind, { type, search, at: startAt() }));
  /** A kind's icon in its color chip, as its rows show it. */
  const look = (k: TimelineEntryKind) => {
    const { Icon, accent, look } = KIND_META[k];
    return { icon: Icon, chip: { accent, look } };
  };
  const kind = (k: TimelineEntryKind, onAction: () => void) => ({
    id: k,
    label: labelWords({ entryKind }, k, words),
    ...look(k),
    onAction,
  });
  const items: MenuEntry[] = [
    kind("note", () => void navigate(appUrls.newEntry(groupId, "note", { at: startAt() }))),
    kind("event", () => void navigate(appUrls.newEntry(groupId, "event", { at: startAt() }))),
    kind("labResults", () => void navigate(appUrls.newEntry(groupId, "labResults", { at: startAt() }))),
    kind("dose", () => toSheet(appUrls.newDose(groupId, { search, at: startAt() }))),
    kind("symptom", () => sheet("symptom")),
    kind("nutrition", () => sheet("nutrition")),
    {
      type: "group",
      id: "vitals",
      label: labelWords({ entryKind }, "vital", words),
      ...look("vital"),
      items: VITAL_TYPES.map((type) => ({
        id: `vital-${type}`,
        label: labelWords({ vital }, type, words),
        onAction: () => sheet("vital", type),
      })),
    },
  ];
  return (
    <Menu
      label={t("quickAdd.to", { day: label })}
      variant="outlined"
      size="sm"
      shape="square"
      className="-my-1"
      items={items}
      width="md"
      scrollable
    >
      <Plus className={ICON} aria-hidden="true" />
    </Menu>
  );
}

/**
 * The add sheets' route modules, fetched once for the whole list (not per
 * day's +), so they open offline.
 */
export function QuickAddPrefetch({ groupId }: { groupId: string }) {
  return (
    <>
      <PrefetchPage page={appUrls.newSheet(groupId, "symptom")} />
      <PrefetchPage page={appUrls.newDose(groupId)} />
    </>
  );
}

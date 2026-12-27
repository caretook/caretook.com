import type { TimelineEntryKind, VitalType } from "@caretook/data/schema";
import type { MenuEntry } from "~/components/ui";
import type { SheetKind } from "~/lib/timeline/urls";

import { labelWords, scan as scanText, timelineForms } from "@caretook/data/i18n";
import { entryKind } from "@caretook/data/labels/timeline";
import { vital } from "@caretook/data/labels/vitals";
import { VITAL_TYPES } from "@caretook/data/schema";
import { Plus, ScanText } from "lucide-react";
import { useLocation, useNavigate } from "react-router";
import { DisplayScan } from "~/components/display-scan/DisplayScan";
import { ICON, Menu, PrefetchPage } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useFlag } from "~/lib/app-shell/flags";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { KIND_META } from "~/lib/timeline/entryDisplay";
import { localTimeZone } from "~/lib/core/format";
import { useDisplayKinds } from "~/lib/scan/displayRead";
import { getSync } from "~/lib/sync";
import { addScannedVitals } from "~/lib/timeline/addScannedVitals";
import { SHEET_LINK_STATE } from "./sheet";
import { dayKeyIn, dayStartAt } from "~/lib/timeline/timelineDays";

/**
 * A day heading's + button ("Add to Today", "Add to Monday, Nov 16"; writers
 * only: `DayHeader` leaves it out for viewers and in easy mode), opening
 * one menu of what can be added: Note, Event, Lab results, Paperwork (while its flag is on), Dose,
 * Symptom, Nutrition, then "Vitals", a group that expands in place to each vital type. Notes, events,
 * lab results and paperwork open their page; doses, symptoms, nutrition and vitals their add sheet over the timeline (which keeps the scroll position
 * and the filters, and carries `SHEET_LINK_STATE`). Today's adds start at
 * now; another day's at 12:00 that day (`dayStartAt`, passed as `?at=`).
 *
 * On `today`'s menu, on a phone that can read a device's screen, "Scan a reading" stands first: it opens the
 * camera at once, with no reading chosen and no sheet between (`DisplayScan`), and Cancel or Save comes back to
 * the timeline where it was. Only today's: a photo is a reading of now.
 */
export function QuickAddMenu({
  groupId,
  dayKey,
  label,
  today = false,
}: {
  groupId: string;
  dayKey: string;
  label: string;
  today?: boolean;
}) {
  const navigate = useNavigate();
  const t = useText(timelineForms);
  const scanWords = useText(scanText);
  const displayKinds = useDisplayKinds();
  const paperworkOn = useFlag("paperwork");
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
    // Unready until it has been tried: off in production (docs/domain/feature-flags.md).
    ...(paperworkOn
      ? [kind("paperwork", () => void navigate(appUrls.newEntry(groupId, "paperwork", { at: startAt() })))]
      : []),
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
  const menu = (scan?: () => void) => (
    <Menu
      label={t("quickAdd.to", { day: label })}
      variant="outlined"
      size="sm"
      shape="square"
      className="-my-1"
      items={
        scan
          ? [
              {
                id: "scan-reading",
                label: scanWords("display.title"),
                icon: ScanText,
                chip: look("vital").chip,
                onAction: scan,
              },
              ...items,
            ]
          : items
      }
      width="md"
      // Tall enough for every row at once (eight with the scan, nine with Paperwork too), a row never cut where the screen has the room;
      // on a short screen, or with Vitals opened, it scrolls.
      scrollable={660}
    >
      <Plus className={ICON} aria-hidden="true" />
    </Menu>
  );
  if (!today) return menu();
  // Today's menu always stands in the scan, with or without a kind to read: the phone says what it reads a
  // moment after the page opens, and a menu drawn anew then would close under the finger that opened it.
  return (
    <DisplayScan kinds={displayKinds} save={(readings) => addScannedVitals(getSync(), groupId, readings)}>
      {(open) => menu(displayKinds.length ? open : undefined)}
    </DisplayScan>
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

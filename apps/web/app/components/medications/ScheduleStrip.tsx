import type { MouseEvent } from "react";
import type { LinkProps } from "react-router";
import type { LocalPass, PassRow } from "~/lib/medications/medicationPasses.sync";
import type { LocalMedication, MedicationRow } from "~/lib/medications/medications.sync";
import type { PillChoice } from "~/lib/medications/pillTimes";

import { medications } from "@caretook/data/i18n";
import { useId, useRef, useState } from "react";
import { Link } from "react-router";
import { HIT_AREA, LINK, Message, TITLE_SUB } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { feltTick } from "~/lib/core/savedTap";
import { useText } from "~/lib/i18n/useText";
import { passesQuery, toPasses, useSchedulePasses } from "~/lib/medications/medicationPasses.sync";
import { endAddUndo } from "~/lib/medications/addUndo";
import { medicationQuery, toMedication, updateMedication } from "~/lib/medications/medications.sync";
import { medicationSheetStateAt } from "~/lib/medications/medicationSheets";
import { pillChoice, pillSchedule } from "~/lib/medications/pillTimes";
import { getSync, useLiveQuery } from "~/lib/sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { MedicationCard } from "./MedicationCard";
import { PillButtons, usePillLabels } from "./SchedulePills";

/** Where "More options" goes, when not the edit sheet over the list; `onClick` runs as it is left for. */
type More = Pick<LinkProps, "to" | "state" | "onClick">;

type Scheduled = Pick<LocalMedication, "id" | "groupId" | "schedule" | "updatedAt">;

/**
 * The choice shown and its save. A tap shows at once and saves as an edit of
 * the schedule alone, with any med time it needs. One save at a time: taps
 * made meanwhile go in one after it, over the med times it made. A refusal
 * goes back to what is stored. `saved`: once no save is on its way, whether
 * all went in; null with none.
 */
function useStripChoice(medication: Scheduled, passes: readonly LocalPass[]) {
  const t = useText(medications);
  const labels = usePillLabels();
  const stored = pillChoice(medication.schedule, passes);
  // What was tapped stands until the live row is as new as its save (`saved`, null until it is through): a
  // row still on its way is an earlier tap's.
  const [tapped, setTapped] = useState<{ choice: PillChoice; saved: string | null } | null>(null);
  const [error, setError] = useState("");
  if (tapped?.saved && stored && Date.parse(medication.updatedAt) >= Date.parse(tapped.saved))
    setTapped(null);

  const next = useRef<PillChoice | null>(null);
  const saving = useRef<Promise<boolean> | null>(null);
  // Back to what is stored, saying why.
  const failed = (why: string) => {
    next.current = null;
    setError(why);
    setTapped(null);
  };
  // The row as saved, for when the live one has caught up; without it the live row shows by itself.
  const savedAt = async () => {
    try {
      const [row] = await readRows<MedicationRow>(getSync(), medicationQuery(medication.id));
      return (row && toMedication(row)?.updatedAt) ?? null;
    } catch (e) {
      console.error("Couldn't read a schedule back once saved", e);
      return null;
    }
  };
  const save = async (): Promise<boolean> => {
    const db = getSync();
    while (next.current) {
      const choice = next.current;
      next.current = null;
      const live = toPasses(await readRows<PassRow>(db, passesQuery(medication.groupId)));
      const { schedule, passes: made } = pillSchedule(choice, live, labels);
      const result = await updateMedication(db, medication.id, { schedule }, { passes: made });
      if (!result.ok) {
        failed(result.error);
        return false;
      }
      feltTick();
      endAddUndo(medication.groupId, medication.id);
    }
    const saved = await savedAt();
    // A tap came meanwhile: its own save follows.
    if (next.current) return save();
    setTapped((one) => (one && saved ? { ...one, saved } : null));
    return true;
  };
  const choose = (choice: PillChoice) => {
    setError("");
    setTapped({ choice, saved: null });
    next.current = choice;
    saving.current ??= save()
      .catch((e: unknown) => {
        console.error("Couldn't save a schedule tapped", e);
        failed(t("pills.notSaved"));
        return false;
      })
      .finally(() => (saving.current = null));
  };
  return { choice: tapped?.choice ?? stored, choose, labels, error, saved: () => saving.current };
}

/**
 * The one quick way to set a medication's schedule: the times of day to tap
 * (`PillButtons`), each tap saved at once, with no Save, toast or Undo (the
 * same tap again takes it back), and "More options" to the full form at its
 * schedule for what they can't say, once a tap's save is through (a refused
 * one stays, to say why). Nothing where they can't say the schedule
 * it has. For who may write, on a current medication: the caller sees to it,
 * and lifts it over a card's stretched link.
 */
export function ScheduleStrip({
  medication,
  passes,
  more,
}: {
  medication: Scheduled;
  /** The group's passes, deleted ones too (`useSchedulePasses`). */
  passes: readonly LocalPass[];
  more?: More;
}) {
  const t = useText(medications);
  const id = useId();
  const { choice, choose, labels, error, saved } = useStripChoice(medication, passes);
  const leaving = useRef(false);
  // The form opens on the schedule as stored: opened over a save on its way, it would show, and save, the one before.
  const openMore = (e: MouseEvent<HTMLAnchorElement>) => {
    const pending = saved();
    if (!pending) return more?.onClick?.(e);
    e.preventDefault();
    if (leaving.current) return;
    leaving.current = true;
    const { currentTarget: link, metaKey, ctrlKey, shiftKey, altKey } = e;
    const again = { bubbles: true, cancelable: true, metaKey, ctrlKey, shiftKey, altKey };
    void pending.then((ok) => {
      leaving.current = false;
      // The same press again, now with nothing to wait for.
      if (ok && link.isConnected) link.dispatchEvent(new window.MouseEvent("click", again));
    });
  };
  if (!choice) return null;
  return (
    <div
      role="group"
      aria-labelledby={id}
      className="rounded-box bg-base-300/40 flex flex-col gap-2 p-3"
      data-schedule-strip={medication.id}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p id={id} className={TITLE_SUB}>
          {t("pills.title")}
        </p>
        <Link
          to={appUrls.editMedication(medication.groupId, medication.id, "list")}
          state={medicationSheetStateAt("schedule")}
          preventScrollReset
          {...more}
          onClick={openMore}
          className={`${LINK} ${HIT_AREA} text-sm`}
          data-schedule-more=""
        >
          {t("pills.more")}
        </Link>
      </div>
      <PillButtons choice={choice} labels={labels} onChoice={choose} />
      <Message tone="error">{error}</Message>
    </div>
  );
}

const NO_ROWS: MedicationRow[] = [];

/**
 * `ScheduleStrip` for a screen that holds only the medication's id (Jot's
 * line): both read live. Nothing once it is gone or stopped, or for a reader.
 * `card`: in the medication's own card, a row of a `List`, where several stand
 * together; its name opens nothing, for the screen is over the page.
 */
export function MedicationScheduleStrip({
  groupId,
  medicationId,
  more,
  card = false,
}: {
  groupId: string;
  medicationId: string;
  more?: More;
  card?: boolean;
}) {
  const { canWrite } = useGroup();
  const passes = useSchedulePasses(groupId);
  const query = medicationQuery(medicationId);
  const [row] = useLiveQuery<MedicationRow>(query.sql, query.params, NO_ROWS);
  const medication = row ? toMedication(row) : null;
  if (!canWrite || !medication || medication.deletedAt || medication.status !== "current") return null;
  const strip = <ScheduleStrip medication={medication} passes={passes} more={more} />;
  if (!card) return strip;
  return (
    <MedicationCard medication={medication} groupId={groupId} open={null}>
      <div className="my-2 empty:hidden">{strip}</div>
    </MedicationCard>
  );
}

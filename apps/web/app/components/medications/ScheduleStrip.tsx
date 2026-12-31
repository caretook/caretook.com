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
import { dropAction, recentActions } from "~/lib/app-shell/recentActions";
import { feltTick } from "~/lib/core/savedTap";
import { useText } from "~/lib/i18n/useText";
import { passesQuery, toPasses, useSchedulePasses } from "~/lib/medications/medicationPasses.sync";
import { medicationQuery, toMedication, updateMedication } from "~/lib/medications/medications.sync";
import { medicationSheetStateAt } from "~/lib/medications/medicationSheets";
import { pillChoice, pillSchedule } from "~/lib/medications/pillTimes";
import { getSync, useLiveQuery } from "~/lib/sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { PillButtons, usePillLabels } from "./SchedulePills";

/** Where "More options" goes, when not the edit sheet over the list; `onClick` runs as it is left for. */
type More = Pick<LinkProps, "to" | "state" | "onClick">;

type Scheduled = Pick<LocalMedication, "id" | "groupId" | "schedule" | "updatedAt">;

/** The Add's Undo ends once its medication has a schedule: it refuses one that was changed, so it isn't offered. */
const endAddUndo = ({ id, groupId }: Scheduled) => {
  const add = recentActions(groupId).find(
    ({ data }) =>
      typeof data === "object" && data !== null && "medicationId" in data && data.medicationId === id,
  );
  if (add) dropAction(add.id);
};

/**
 * The choice shown and its save. A tap shows at once and saves as an edit of
 * the schedule alone, with any med time it needs. One save at a time: taps
 * made meanwhile go in one after it, over the med times it made. A refusal
 * goes back to what is stored.
 */
function useStripChoice(medication: Scheduled, passes: readonly LocalPass[]) {
  const labels = usePillLabels();
  const stored = pillChoice(medication.schedule, passes);
  // What was tapped stands until the live row is as new as its save (`saved`, null until it is through): a
  // row still on its way is an earlier tap's.
  const [tapped, setTapped] = useState<{ choice: PillChoice; saved: string | null } | null>(null);
  const [error, setError] = useState("");
  if (tapped?.saved && stored && Date.parse(medication.updatedAt) >= Date.parse(tapped.saved))
    setTapped(null);

  const next = useRef<PillChoice | null>(null);
  const saving = useRef(false);
  const save = async () => {
    const db = getSync();
    while (next.current) {
      const choice = next.current;
      next.current = null;
      const live = toPasses(await readRows<PassRow>(db, passesQuery(medication.groupId)));
      const { schedule, passes: made } = pillSchedule(choice, live, labels);
      const result = await updateMedication(db, medication.id, { schedule }, { passes: made });
      if (!result.ok) {
        next.current = null;
        setError(result.error);
        setTapped(null);
        return;
      }
      feltTick();
      endAddUndo(medication);
    }
    const [row] = await readRows<MedicationRow>(db, medicationQuery(medication.id));
    const saved = row && toMedication(row)?.updatedAt;
    // Unless a tap came meanwhile, whose own save follows.
    if (!next.current) setTapped((one) => (one && saved ? { ...one, saved } : null));
    else await save();
  };
  const choose = (choice: PillChoice) => {
    setError("");
    setTapped({ choice, saved: null });
    next.current = choice;
    if (saving.current) return;
    saving.current = true;
    void save().finally(() => (saving.current = false));
  };
  return { choice: tapped?.choice ?? stored, choose, labels, error };
}

/**
 * The one quick way to set a medication's schedule: the times of day to tap
 * (`PillButtons`), each tap saved at once, with no Save, toast or Undo (the
 * same tap again takes it back), and "More options" to the full form at its
 * schedule for what they can't say. Nothing where they can't say the schedule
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
  const { choice, choose, labels, error } = useStripChoice(medication, passes);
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
 */
export function MedicationScheduleStrip({
  groupId,
  medicationId,
  more,
}: {
  groupId: string;
  medicationId: string;
  more?: More;
}) {
  const { canWrite } = useGroup();
  const passes = useSchedulePasses(groupId);
  const query = medicationQuery(medicationId);
  const [row] = useLiveQuery<MedicationRow>(query.sql, query.params, NO_ROWS);
  const medication = row ? toMedication(row) : null;
  if (!canWrite || !medication || medication.deletedAt || medication.status !== "current") return null;
  return <ScheduleStrip medication={medication} passes={passes} more={more} />;
}

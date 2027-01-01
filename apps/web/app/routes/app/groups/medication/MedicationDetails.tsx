import type { LocalPass } from "~/lib/medications/medicationPasses.sync";
import type { LocalMedication } from "~/lib/medications/medications.sync";

import { labelWords, medicationPrint } from "@caretook/data/i18n";
import { medicationType } from "@caretook/data/labels/medicationTypes";
import { Plus } from "lucide-react";
import { Fragment, useState } from "react";
import { Fact, Facts } from "~/components/facts";
import { RecordLink } from "~/components/links";
import { ScheduleStrip } from "~/components/medications";
import { EmptyState, Section, TEXT_CAP } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { keepUnits } from "~/lib/core/keepUnits";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { medicationSheetStateAt } from "~/lib/medications/medicationSheets";
import { KIND_META } from "~/lib/timeline/entryDisplay";
import { PROFILE_SHEET_STATE } from "~/lib/profiles/profileSheetLink";
import { useZoneNote } from "~/lib/profiles/useZoneNote";
import { formatDate, scheduleText, scheduleWithPasses, stoppedText } from "@caretook/data/schema";

/**
 * What the medication is (its type, or "not set") and how it's taken
 * (schedule, dose, directions, the conditions it's for, reason, dates), and
 * how and why it stopped. The short facts come first, two to a row. Only
 * what's set is shown, but for the type. Each condition opens its sheet over
 * the profile, and closing it comes back here. While a current one has no
 * schedule, writers get the `ScheduleStrip` in its place; it stays under the
 * schedule once one is set, until the page is left.
 */
export function MedicationDetails({
  groupId,
  medication,
  conditions,
  passes,
  recipientTimeZone,
  canWrite,
}: {
  groupId: string;
  medication: LocalMedication;
  /** The live conditions it's for, by name. */
  conditions: readonly { id: string; name: string }[];
  /** The group's passes, deleted ones too: the schedule reads by pass name. */
  passes: readonly LocalPass[];
  recipientTimeZone: string | null;
  canWrite: boolean;
}) {
  const t = useText(medicationPrint);
  const words = useWords();
  const zoneNote = useZoneNote(recipientTimeZone);
  const stopped = stoppedText(medication, undefined, words);
  const schedules = canWrite && medication.status === "current";
  const unset = medication.schedule.type === "unknown";
  /** Whether the schedule is said by times of day: the others name none a zone could change. */
  const timed = scheduleWithPasses(medication.schedule, passes).type === "scheduled";
  // The medication whose strip was shown here.
  const [stripFor, setStripFor] = useState<string | null>(null);
  if (schedules && unset && stripFor !== medication.id) setStripFor(medication.id);
  const strip = schedules && (unset || stripFor === medication.id);

  return (
    <Section title={t("page.details.title")} id="details">
      {stopped && (
        <div
          role="note"
          className="rounded-box border-base-300 bg-base-100 border px-3 py-2"
          data-medication-stopped
        >
          <span>
            {stopped}
            {medication.stopNote && (
              <span className={`block text-sm ${TEXT_CAP}`}>{medication.stopNote}</span>
            )}
          </span>
        </div>
      )}

      <Facts data-medication-details="">
        <Fact data-detail="type" label={t("page.details.type")}>
          {medication.type
            ? labelWords({ medicationType }, medication.type, words)
            : t("page.details.typeNotSet")}
        </Fact>
        {medication.dose && (
          <Fact data-detail="dose" label={t("page.details.dose")}>
            {keepUnits(medication.dose)}
          </Fact>
        )}
        {medication.startedOn && (
          <Fact data-detail="started" label={t("page.details.started")}>
            {formatDate(medication.startedOn, words.locale)}
          </Fact>
        )}
        <Fact data-detail="schedule" label={t("page.details.schedule")} wide>
          {!(strip && unset) && (
            <>
              {keepUnits(scheduleText(medication.schedule, passes, medication.dose, words))}
              {timed && zoneNote && <span className="text-muted block text-sm">{zoneNote}</span>}
            </>
          )}
          {strip && (
            <div className={unset ? "mt-1" : "mt-2"}>
              <ScheduleStrip key={medication.id} medication={medication} passes={passes} />
            </div>
          )}
        </Fact>
        {medication.directions && (
          <Fact data-detail="directions" label={t("page.details.directions")} wide>
            <span className={`block ${TEXT_CAP}`}>{keepUnits(medication.directions)}</span>
          </Fact>
        )}
        {conditions.length > 0 && (
          <Fact data-detail="for" label={t("page.details.for")} wide>
            {conditions.map((c, i) => (
              <Fragment key={c.id}>
                <RecordLink
                  to={appUrls.condition(groupId, c.id)}
                  state={PROFILE_SHEET_STATE}
                  icon={KIND_META.conditionChange.Icon}
                  accent={KIND_META.conditionChange.accent}
                  comma={i < conditions.length - 1}
                  data-medication-condition={c.id}
                >
                  {c.name}
                </RecordLink>{" "}
              </Fragment>
            ))}
          </Fact>
        )}
        {medication.reason && (
          <Fact data-detail="reason" label={t("page.details.reason")} wide>
            <span className={`block ${TEXT_CAP}`}>{keepUnits(medication.reason)}</span>
          </Fact>
        )}
      </Facts>
    </Section>
  );
}

/**
 * The refill details: last filled, quantity, refills left, Rx number (only
 * what's set). With none, writers get Add, which opens the edit sheet at them
 * and comes back here.
 */
export function MedicationRefills({
  medication,
  canWrite,
}: {
  medication: LocalMedication;
  canWrite: boolean;
}) {
  const t = useText(medicationPrint);
  const words = useWords();
  const refills = [
    [
      "last-filled",
      t("page.refills.lastFilled"),
      medication.lastFilledOn ? formatDate(medication.lastFilledOn, words.locale) : null,
    ],
    ["quantity", t("page.refills.quantity"), medication.quantity && keepUnits(medication.quantity)],
    [
      "refills-left",
      t("page.refills.refillsLeft"),
      medication.refillsLeft === null ? null : String(medication.refillsLeft),
    ],
    ["rx-number", t("page.refills.rxNumber"), medication.rxNumber],
  ].filter((row): row is [string, string, string] => !!row[2]);
  return (
    <Section title={t("page.refills.title")} id="refills" data-medication-refills="">
      {refills.length === 0 ? (
        <EmptyState
          action={
            canWrite
              ? {
                  label: t("page.add"),
                  name: t("page.refills.add"),
                  icon: Plus,
                  to: appUrls.editMedication(medication.groupId, medication.id, "list"),
                  state: medicationSheetStateAt("refills"),
                }
              : undefined
          }
        >
          {t("page.refills.none")}
        </EmptyState>
      ) : (
        <Facts>
          {refills.map(([id, label, value]) => (
            <Fact key={id} data-detail={id} label={label}>
              {value}
            </Fact>
          ))}
        </Facts>
      )}
    </Section>
  );
}

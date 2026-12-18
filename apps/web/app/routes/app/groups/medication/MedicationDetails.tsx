import type { ReactNode } from "react";
import type { LocalMedication } from "~/lib/medications/medications.sync";

import { labelWords, medicationPrint } from "@caretook/data/i18n";
import { medicationType } from "@caretook/data/labels/medicationTypes";
import { RecordLink } from "~/components/links";
import { EmptyState, Section } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { KIND_META } from "~/lib/timeline/entryDisplay";
import { PROFILE_SHEET_STATE } from "~/lib/profiles/profileSheetLink";
import { useZoneNote } from "~/lib/profiles/useZoneNote";
import type { SchedulePass } from "@caretook/data/schema";
import { formatDate, scheduleText, stoppedText } from "@caretook/data/schema";

function Row({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-0.5 px-3 py-2.5" data-detail={id}>
      <dt className="text-muted w-28 shrink-0 text-sm">{label}</dt>
      <dd className="min-w-0 flex-1 wrap-break-word whitespace-pre-line">{children}</dd>
    </div>
  );
}

const LIST = "rounded-box border-base-300 bg-base-100 divide-base-300 divide-y overflow-hidden border";

/**
 * What the medication is (its type, or "not set") and how it's taken
 * (schedule, dose, directions, the conditions it's for, reason, dates), and
 * how and why it stopped. Only what's set is shown, but for the type. Each condition opens its sheet over the profile, and
 * closing it comes back here.
 */
export function MedicationDetails({
  groupId,
  medication,
  conditions,
  passes,
  recipientTimeZone,
}: {
  groupId: string;
  medication: LocalMedication;
  /** The live conditions it's for, by name. */
  conditions: readonly { id: string; name: string }[];
  /** The group's passes, deleted ones too: the schedule reads by pass name. */
  passes: readonly SchedulePass[];
  recipientTimeZone: string | null;
}) {
  const t = useText(medicationPrint);
  const words = useWords();
  const zoneNote = useZoneNote(recipientTimeZone);
  const stopped = stoppedText(medication, undefined, words);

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
            {medication.stopNote && <span className="block text-sm">{medication.stopNote}</span>}
          </span>
        </div>
      )}

      <dl className={LIST} data-medication-details>
        <Row id="type" label={t("page.details.type")}>
          {medication.type
            ? labelWords({ medicationType }, medication.type, words)
            : t("page.details.typeNotSet")}
        </Row>
        <Row id="schedule" label={t("page.details.schedule")}>
          {scheduleText(medication.schedule, passes, medication.dose, words)}
          {zoneNote && <span className="text-muted block text-sm">{zoneNote}</span>}
        </Row>
        {medication.dose && (
          <Row id="dose" label={t("page.details.dose")}>
            {medication.dose}
          </Row>
        )}
        {medication.directions && (
          <Row id="directions" label={t("page.details.directions")}>
            {medication.directions}
          </Row>
        )}
        {conditions.length > 0 && (
          <Row id="for" label={t("page.details.for")}>
            {conditions.map((c, i) => (
              <span key={c.id}>
                {i > 0 && ", "}
                <RecordLink
                  to={appUrls.condition(groupId, c.id)}
                  state={PROFILE_SHEET_STATE}
                  icon={KIND_META.conditionChange.Icon}
                  accent={KIND_META.conditionChange.accent}
                  data-medication-condition={c.id}
                >
                  {c.name}
                </RecordLink>
              </span>
            ))}
          </Row>
        )}
        {medication.reason && (
          <Row id="reason" label={t("page.details.reason")}>
            {medication.reason}
          </Row>
        )}
        {medication.startedOn && (
          <Row id="started" label={t("page.details.started")}>
            {formatDate(medication.startedOn, words.locale)}
          </Row>
        )}
      </dl>
    </Section>
  );
}

/** The refill details: last filled, quantity, refills left, Rx number (only what's set). */
export function MedicationRefills({ medication }: { medication: LocalMedication }) {
  const t = useText(medicationPrint);
  const words = useWords();
  const refills = [
    [
      "last-filled",
      t("page.refills.lastFilled"),
      medication.lastFilledOn ? formatDate(medication.lastFilledOn, words.locale) : null,
    ],
    ["quantity", t("page.refills.quantity"), medication.quantity],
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
        <EmptyState>{t("page.refills.none")}</EmptyState>
      ) : (
        <dl className={LIST}>
          {refills.map(([id, label, value]) => (
            <Row key={id} id={id} label={label}>
              {value}
            </Row>
          ))}
        </dl>
      )}
    </Section>
  );
}

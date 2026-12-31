import type { LocalPass } from "~/lib/medications/medicationPasses.sync";
import type { Pill, PillChoice } from "~/lib/medications/pillTimes";

import { Fragment, useEffect, useId, useState } from "react";
import { medications } from "@caretook/data/i18n";
import { Button } from "~/components/ui";
import { FIELD_HELP, FIELD_LABEL } from "~/components/ui/styles";
import { useText } from "~/lib/i18n/useText";
import { FIELD } from "~/lib/medications/medicationFormData";
import { PILLS, pillSlots } from "~/lib/medications/pillTimes";

/** The times of day's names on this device, for the buttons and for a med time a save makes. */
export function usePillLabels() {
  const t = useText(medications);
  return Object.fromEntries(PILLS.map((pill) => [pill, t(`pills.${pill}`)])) as Record<Pill, string>;
}

/**
 * The buttons: Morning, Noon, Evening and Bedtime, any of them together, and
 * As needed, which excludes them. A tap says the whole new choice; whoever
 * draws them keeps it (`SchedulePills` posts it, `ScheduleStrip` saves it).
 */
export function PillButtons({
  choice: { pills, asNeeded },
  labels,
  onChoice,
}: {
  choice: PillChoice;
  /** `usePillLabels`. */
  labels: Record<Pill, string>;
  onChoice: (choice: PillChoice) => void;
}) {
  const t = useText(medications);
  return (
    <div className="flex flex-wrap gap-2">
      {PILLS.map((pill) => (
        <Button
          key={pill}
          shape="pill"
          size="sm"
          pressed={pills.includes(pill)}
          data-pill={pill}
          onClick={() =>
            onChoice({
              pills: PILLS.filter((p) => (p === pill) !== pills.includes(p)),
              asNeeded: false,
            })
          }
        >
          {labels[pill]}
        </Button>
      ))}
      <Button
        shape="pill"
        size="sm"
        pressed={asNeeded}
        data-pill="asNeeded"
        onClick={() => onChoice({ pills: [], asNeeded: !asNeeded })}
      >
        {t("pills.asNeeded")}
      </Button>
    </div>
  );
}

/**
 * "When it's taken" as times of day to tap, a second face of the schedule
 * `ScheduleFields` posts: the same fields, so the save reads either. Any of
 * Morning, Noon, Evening and Bedtime together, each the group's med time of
 * that name or a new one (`pillSlots`); or As needed, which excludes them;
 * with none chosen the schedule is unknown.
 */
export function SchedulePills({
  initial,
  passes,
  onSettled,
}: {
  initial: PillChoice;
  /** The group's passes (`useSchedulePasses`). */
  passes: readonly LocalPass[];
  /** As `ScheduleFields`'. */
  onSettled?: () => void;
}) {
  const t = useText(medications);
  // After every render: what the fields post stands in the form by then.
  useEffect(() => onSettled?.());
  const id = useId();
  const [choice, setChoice] = useState(initial);
  const { pills: chosen, asNeeded } = choice;
  const labels = usePillLabels();
  const slots = pillSlots(chosen, passes, labels);
  const type = asNeeded ? "asNeeded" : chosen.length ? "scheduled" : "unknown";
  return (
    <fieldset className="fieldset" aria-describedby={`${id}-help`} data-schedule-pills="">
      <legend className={FIELD_LABEL}>{t("pills.title")}</legend>
      <PillButtons choice={choice} labels={labels} onChoice={setChoice} />
      <p id={`${id}-help`} className={FIELD_HELP}>
        {t("pills.help")}
      </p>
      <input type="hidden" name={FIELD.scheduleType} value={type} />
      {!asNeeded &&
        PILLS.map((pill) => {
          const slot = slots[pill];
          if (!slot) return null;
          if ("passId" in slot)
            return <input key={pill} type="hidden" name={FIELD.passId} value={slot.passId} />;
          // A time row's three fields, each row's in step: the save reads them by their place.
          return (
            <Fragment key={pill}>
              <input type="hidden" name={FIELD.time} value={slot.time} />
              <input type="hidden" name={FIELD.timeAmount} value="" />
              <input type="hidden" name={FIELD.timeName} value={slot.name} />
            </Fragment>
          );
        })}
    </fieldset>
  );
}

import type { LocalPass } from "~/lib/medications/medicationPasses.sync";
import type { Pill, PillChoice } from "~/lib/medications/pillTimes";

import { Fragment, useEffect, useId, useState } from "react";
import { medications } from "@caretook/data/i18n";
import { Button } from "~/components/ui";
import { FIELD_HELP, FIELD_LABEL } from "~/components/ui/styles";
import { useText } from "~/lib/i18n/useText";
import { FIELD } from "~/lib/medications/medicationFormData";
import { PILLS, pillSlots } from "~/lib/medications/pillTimes";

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
  const [chosen, setChosen] = useState<readonly Pill[]>(initial.pills);
  const [asNeeded, setAsNeeded] = useState(initial.asNeeded);
  const labels = Object.fromEntries(PILLS.map((pill) => [pill, t(`pills.${pill}`)])) as Record<Pill, string>;
  const slots = pillSlots(chosen, passes, labels);
  const type = asNeeded ? "asNeeded" : chosen.length ? "scheduled" : "unknown";
  return (
    <fieldset className="fieldset" aria-describedby={`${id}-help`} data-schedule-pills="">
      <legend className={FIELD_LABEL}>{t("pills.title")}</legend>
      <div className="flex flex-wrap gap-2">
        {PILLS.map((pill) => (
          <Button
            key={pill}
            shape="pill"
            size="sm"
            pressed={chosen.includes(pill)}
            data-pill={pill}
            onClick={() => {
              setAsNeeded(false);
              setChosen((all) => (all.includes(pill) ? all.filter((p) => p !== pill) : [...all, pill]));
            }}
          >
            {labels[pill]}
          </Button>
        ))}
        <Button
          shape="pill"
          size="sm"
          pressed={asNeeded}
          data-pill="asNeeded"
          onClick={() => {
            setChosen([]);
            setAsNeeded((on) => !on);
          }}
        >
          {t("pills.asNeeded")}
        </Button>
      </div>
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

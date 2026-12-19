import type { FieldIssue } from "~/lib/core/api";
import type { TimeRow } from "~/lib/medications/scheduleSlots";

import { X } from "lucide-react";
import { medications } from "@caretook/data/i18n";
import { MEDICATION_LIMITS, MEDICATION_PASS_LIMITS } from "@caretook/data/schema";
import { Field, IconButton, TimeSelect } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { FIELD } from "~/lib/medications/medicationFormData";

const issueFor = (issues: FieldIssue[], path: string) => issues.find((i) => i.path === path)?.message;

/**
 * One added time in the Times list (`SetTimesFields`): its hour and minute,
 * amount and remove on one line, and under it an optional name, which makes
 * the time a med time for the whole group. A row always posts one `time`,
 * `timeAmount` and `timeName`, so the form's reader can line them up: without
 * its Name box (no room for another med time) the name is posted empty.
 */
export function TimeSlotRow({
  time,
  index,
  placeholder,
  zone,
  issues,
  canName,
  nameHelpId,
  onChange,
  onRemove,
}: {
  time: TimeRow;
  /** Its place among the added times, which the fields' names and issues count. */
  index: number;
  /** The amount's placeholder: the usual dose as typed. */
  placeholder: string;
  /** The recipient's zone. */
  zone: string;
  issues: FieldIssue[];
  /** Whether it shows its Name box. */
  canName: boolean;
  /** The id of the line that says what a name does. */
  nameHelpId: string;
  onChange: (change: Partial<TimeRow>) => void;
  onRemove: () => void;
}) {
  const t = useText(medications);
  const number = index + 1;
  return (
    <li className="space-y-1.5" data-time-slot>
      <div className="flex items-start gap-x-2" data-time-line>
        <TimeSelect
          label={t("schedule.time", { number })}
          labelHidden
          name={FIELD.time}
          className="w-44"
          timeZone={zone}
          error={issueFor(issues, `schedule.times.${index}`)}
          value={time.value}
          onChange={(value) => onChange({ value })}
        />
        <Field
          label={t("schedule.timeAmount", { number })}
          labelHidden
          className="min-w-0 grow"
          error={issueFor(issues, `schedule.times.${index}.amount`)}
          kind="input"
        >
          {(control) => (
            <input
              {...control}
              name={FIELD.timeAmount}
              maxLength={MEDICATION_LIMITS.doseAmount}
              placeholder={placeholder}
              autoComplete="off"
              value={time.amount}
              onChange={(e) => onChange({ amount: e.target.value })}
            />
          )}
        </Field>
        <IconButton
          label={t("schedule.removeTime", { number })}
          icon={X}
          className="mt-1.5"
          onPress={onRemove}
        />
      </div>
      {canName ? (
        <Field
          label={t("schedule.timeName", { number })}
          labelHidden
          error={issueFor(issues, `schedule.times.${index}.name`)}
          kind="input"
        >
          {(control) => (
            <input
              {...control}
              aria-describedby={[control["aria-describedby"], nameHelpId].filter(Boolean).join(" ")}
              name={FIELD.timeName}
              maxLength={MEDICATION_PASS_LIMITS.name}
              placeholder={t("schedule.nameHint")}
              autoComplete="off"
              value={time.name}
              onChange={(e) => onChange({ name: e.target.value })}
            />
          )}
        </Field>
      ) : (
        <input type="hidden" name={FIELD.timeName} value="" />
      )}
    </li>
  );
}

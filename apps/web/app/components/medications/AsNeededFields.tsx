import type { AsNeededTiming } from "@caretook/data/schema";
import type { FieldIssue } from "~/lib/core/api";

import { medications } from "@caretook/data/i18n";
import { INTERVAL_LIMITS, MEDICATION_LIMITS } from "@caretook/data/schema";
import { useId } from "react";
import { Field } from "~/components/ui";
import { FIELD_HELP } from "~/components/ui/styles";
import { useText } from "~/lib/i18n/useText";
import { FIELD } from "~/lib/medications/medicationFormData";

const issueFor = (issues: FieldIssue[], path: string) => issues.find((i) => i.path === path)?.message;

/**
 * As needed's limits, inline under the Schedule or When choice: the most in a
 * day (1–24) and the least hours apart, both optional. The shared schema's
 * messages show on each field, by their path under `issuePath`.
 */
export function AsNeededFields({
  initial,
  issuePath,
  issues,
}: {
  /** The stored limits, or null for new ones. */
  initial: Omit<AsNeededTiming, "type"> | null;
  /** Where the limits are in what's saved: a medication's `schedule`, or a Med time's `timing`. */
  issuePath: "schedule" | "timing";
  issues: FieldIssue[];
}) {
  const t = useText(medications);
  const helpId = useId();
  const described = (by: string | undefined) => [by, helpId].filter(Boolean).join(" ");
  return (
    <div>
      <div className="grid grid-cols-2 gap-x-3">
        <Field label={t("schedule.most")} error={issueFor(issues, `${issuePath}.maxPerDay`)}>
          {(control) => (
            <input
              {...control}
              aria-describedby={described(control["aria-describedby"])}
              type="number"
              inputMode="numeric"
              name={FIELD.maxPerDay}
              min={1}
              max={MEDICATION_LIMITS.maxPerDay}
              step={1}
              className="input no-stepper w-full"
              defaultValue={initial?.maxPerDay ?? ""}
            />
          )}
        </Field>
        <Field label={t("schedule.least")} error={issueFor(issues, `${issuePath}.minMinutes`)}>
          {(control) => (
            <input
              {...control}
              aria-describedby={described(control["aria-describedby"])}
              type="number"
              inputMode="numeric"
              name={FIELD.minHours}
              min={INTERVAL_LIMITS.minMinutes / 60}
              max={INTERVAL_LIMITS.maxMinutes / 60}
              step={1}
              className="input no-stepper w-full"
              defaultValue={initial?.minMinutes ? initial.minMinutes / 60 : ""}
            />
          )}
        </Field>
      </div>
      <p id={helpId} className={FIELD_HELP}>
        {t("schedule.limitsHelp")}
      </p>
    </div>
  );
}

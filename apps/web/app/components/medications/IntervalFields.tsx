import type { IntervalAnchor, IntervalRule } from "@caretook/data/schema";
import type { FieldIssue } from "~/lib/core/api";
import type { IntervalAnchors } from "~/lib/medications/medicationFormData";

import { useState } from "react";
import { medications } from "@caretook/data/i18n";
import { INTERVAL_LIMITS } from "@caretook/data/schema";
import { ChoiceGroup, Field } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import {
  FIELD,
  instantFromInput,
  nextDoseDefault,
  zonedInputValue,
} from "~/lib/medications/medicationFormData";

const issueFor = (issues: FieldIssue[], path: string) => issues.find((i) => i.path === path)?.message;

const ANCHORS = ["due", "given"] as const satisfies readonly IntervalAnchor[];

const HOUR = 60;

/** The hours as typed, in minutes, when they're whole hours in range; else null. */
const minutesOf = (hours: string) => {
  const minutes = Number(hours.trim()) * HOUR;
  const valid =
    hours.trim() !== "" &&
    Number.isInteger(minutes / HOUR) &&
    minutes >= INTERVAL_LIMITS.minMinutes &&
    minutes <= INTERVAL_LIMITS.maxMinutes;
  return valid ? minutes : null;
};

/**
 * Every few hours, inline under the Schedule choice: the hours between doses
 * (1–24), counted from the due time or from when given, and Next dose at (in
 * the recipient's zone). Until it's typed, Next dose at follows the rule: an
 * interval medication left on its own hours and anchor shows its next open
 * dose and keeps its first dose as saved (no change entry); a new rule, or a
 * change of hours or anchor, starts at the last due time (from due) or the
 * last answer (from given) plus the new interval, else now
 * (`nextDoseDefault`). The moment posts as `startsAt`; the shared schema's
 * messages show on each field, by their path under `issuePath`.
 */
export function IntervalFields({
  initial,
  issuePath,
  anchors,
  zone,
  zoneNote,
  issues,
}: {
  /** The stored rule, or null for a first one. */
  initial: IntervalRule | null;
  /** Where the rule is in what's saved: a medication's `schedule`, or a Med time's `timing`. */
  issuePath: "schedule" | "timing";
  /** The medication's or Med time's last due time, last answer and next dose (editing one), else null. */
  anchors: IntervalAnchors | null;
  /** The recipient's zone: Next dose at is read in it. */
  zone: string;
  zoneNote: string | null;
  issues: FieldIssue[];
}) {
  const t = useText(medications);
  const [hours, setHours] = useState(initial ? String(initial.everyMinutes / HOUR) : "");
  const [from, setFrom] = useState<IntervalAnchor>(initial?.from ?? "due");
  // Null until typed: it follows the rule.
  const [typed, setTyped] = useState<string | null>(null);
  const [now] = useState(() => new Date());

  const everyMinutes = minutesOf(hours);
  const sameRule = !!initial && everyMinutes === initial.everyMinutes && from === initial.from;
  const fallback = sameRule
    ? (anchors?.nextAt ?? initial.startsAt)
    : nextDoseDefault({ from, everyMinutes, anchors, now });
  const shown = typed ?? zonedInputValue(fallback, zone);
  const startsAt = typed !== null ? instantFromInput(typed, zone) : sameRule ? initial.startsAt : fallback;

  return (
    <div className="space-y-1" data-interval>
      <Field
        label={t("schedule.hours")}
        error={issueFor(issues, `${issuePath}.everyMinutes`)}
        kind="input"
        required
      >
        {(control) => (
          <input
            {...control}
            type="number"
            inputMode="numeric"
            name={FIELD.everyHours}
            min={INTERVAL_LIMITS.minMinutes / HOUR}
            max={INTERVAL_LIMITS.maxMinutes / HOUR}
            step={1}
            className="input w-32"
            value={hours}
            onChange={(e) => setHours(e.target.value)}
          />
        )}
      </Field>
      <ChoiceGroup
        name={FIELD.intervalFrom}
        label={t("schedule.counted")}
        options={ANCHORS.map((value) => ({ value, label: t(`schedule.from.${value}`) }))}
        value={from}
        onChange={setFrom}
        error={issueFor(issues, `${issuePath}.from`)}
        required
      />
      <Field
        label={t("schedule.nextAt")}
        help={zoneNote ? t("schedule.zone", { note: zoneNote }) : undefined}
        error={issueFor(issues, `${issuePath}.startsAt`)}
        kind="input"
        required
      >
        {(control) => (
          <input
            {...control}
            type="datetime-local"
            name={FIELD.nextDoseAt}
            className="input w-60"
            value={shown}
            onChange={(e) => setTyped(e.target.value)}
          />
        )}
      </Field>
      <input type="hidden" name={FIELD.startsAt} value={startsAt} />
    </div>
  );
}

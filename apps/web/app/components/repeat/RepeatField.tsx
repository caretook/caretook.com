import type { SeriesTiming } from "@caretook/data/series";
import type { RepeatChoice, RepeatEndChoice, RepeatPreset } from "~/lib/appointments/repeatChoice";

import { events, labelWords } from "@caretook/data/i18n";
import { repeatPreset } from "@caretook/data/labels/appointments";
import { seriesCrossFieldIssues } from "@caretook/data/schema";
import { nextVisits } from "@caretook/data/series";
import { ChipGroup, ChoiceGroup, Field } from "~/components/ui";
import {
  choiceRule,
  endLabels,
  monthlyOptions,
  REPEAT_PRESETS,
  toggleWeekday,
  unitText,
  visitLabel,
} from "~/lib/appointments/repeatChoice";
import { useMessageText } from "~/lib/i18n/errorText";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import type { RepeatFreq } from "@caretook/data/domain";
import { parseRule, REPEAT_FREQS, repeatText, ruleText, WEEKDAYS, weekdayName } from "@caretook/data/domain";

/** What repeats: an appointment's visits, or a repeating todo, counted in times. */
export type RepeatKind = "event" | "note" | "todo";

/** The series wording's kind: visits for an appointment, times otherwise. */
const textKind = (kind: RepeatKind) => (kind === "event" ? "event" : "note");

/** What the field's choice gives: its rule text, or why it can't be saved (null for Doesn't repeat). */
export const repeatOutcome = (choice: RepeatChoice, timing: Omit<SeriesTiming, "rule">, kind: RepeatKind) => {
  const rule = choiceRule(choice, timing.startsOn);
  if (!rule) return { rule: null, problem: null };
  const text = ruleText(rule);
  const parsed = parseRule(text);
  if (!parsed.ok) return { rule: null, problem: parsed.problem };
  const issue = seriesCrossFieldIssues({
    kind,
    rule: text,
    startsOn: timing.startsOn,
    startTime: timing.startTime,
    allDay: timing.allDay,
    title: "x",
    durationMinutes: null,
    place: null,
  }).find((i) => i.path === "rule");
  return issue ? { rule: null, problem: issue.message } : { rule: text, problem: null };
};

/**
 * How an appointment or reminder repeats: Doesn't repeat,
 * Daily, Weekly (on chosen days), Monthly (on the date, the nth weekday or the last day),
 * or Custom (every N days, weeks or months), and how it ends (never, on a
 * date, after N). A live preview says the rule in words and lists the next
 * three visits. Controlled: the caller holds the choice. Loads rrule (the
 * preview), so pages load it only when it opens.
 */
export function RepeatField({
  choice,
  onChange,
  timing,
  kind,
}: {
  choice: RepeatChoice;
  onChange: (choice: RepeatChoice) => void;
  /** The draft's first day and time, in the recipient's zone. */
  timing: Omit<SeriesTiming, "rule">;
  kind: RepeatKind;
}) {
  const t = useText(events);
  const words = useWords();
  const messageText = useMessageText();
  const set = (patch: Partial<RepeatChoice>) => onChange({ ...choice, ...patch });
  const freq: RepeatFreq | null =
    choice.preset === "none" ? null : choice.preset === "custom" ? choice.unit : choice.preset;
  const { rule, problem } = repeatOutcome(choice, timing, kind);
  const preview = rule ? nextVisits({ ...timing, rule }, timing.startsOn, 3) : [];
  const end = endLabels(kind === "event" ? "visits" : "times", words);

  return (
    <div className="space-y-2" data-repeat-field>
      <Field label={t("repeat.title")} kind="select">
        {(control) => (
          <select
            {...control}
            name="repeat"
            value={choice.preset}
            onChange={(e) => set({ preset: e.target.value as RepeatPreset })}
          >
            {REPEAT_PRESETS.map((preset) => (
              <option key={preset} value={preset}>
                {labelWords({ repeatPreset }, preset, words)}
              </option>
            ))}
          </select>
        )}
      </Field>

      {choice.preset === "custom" && (
        <div className="flex items-end gap-2">
          <Field label={t("repeat.every")} kind="input" className="w-24">
            {(control) => (
              <input
                {...control}
                name="interval"
                type="number"
                inputMode="numeric"
                min={1}
                max={99}
                value={choice.interval}
                onChange={(e) => set({ interval: Number(e.target.value) })}
              />
            )}
          </Field>
          <Field label={t("repeat.unit")} kind="select" labelHidden className="flex-1">
            {(control) => (
              <select
                {...control}
                name="unit"
                value={choice.unit}
                onChange={(e) => set({ unit: e.target.value as RepeatFreq })}
              >
                {REPEAT_FREQS.map((unit) => (
                  <option key={unit} value={unit}>
                    {unitText(unit, choice.interval, words)}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
      )}

      {freq === "weekly" && (
        <div className="fieldset">
          <span className="fieldset-legend text-sm">{t("repeat.days")}</span>
          <ChipGroup
            label={t("repeat.days")}
            actions={WEEKDAYS.map((day) => ({
              id: day,
              label: weekdayName(day, "short", words),
              pressed: choice.weekdays.includes(day),
              onPress: () => onChange(toggleWeekday(choice, day)),
            }))}
          />
        </div>
      )}

      {freq === "monthly" && (
        <ChoiceGroup
          name="monthlyBy"
          label={t("repeat.month")}
          options={monthlyOptions(timing.startsOn, choice, words)}
          value={choice.monthlyBy}
          onChange={(monthlyBy) => set({ monthlyBy, keptWeekday: undefined })}
        />
      )}

      {freq && (
        <>
          <ChoiceGroup<RepeatEndChoice>
            name="repeatEnd"
            label={t("repeat.ends")}
            options={[
              { value: "never", label: t("repeat.never") },
              { value: "on", label: t("repeat.onDate") },
              { value: "after", label: end.after },
            ]}
            value={choice.end}
            onChange={(end) => set({ end })}
          />
          {choice.end === "on" && (
            <Field label={t("repeat.lastDay")} kind="input">
              {(control) => (
                <input
                  {...control}
                  name="until"
                  type="date"
                  min={timing.startsOn}
                  value={choice.until}
                  onChange={(e) => set({ until: e.target.value })}
                />
              )}
            </Field>
          )}
          {choice.end === "after" && (
            <Field label={end.count} kind="input">
              {(control) => (
                <input
                  {...control}
                  name="count"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={500}
                  value={choice.count}
                  onChange={(e) => set({ count: Number(e.target.value) })}
                />
              )}
            </Field>
          )}
        </>
      )}

      {freq && (
        <div className="bg-base-200 rounded-box space-y-1 p-3 text-sm" aria-live="polite" data-repeat-preview>
          {problem ? (
            <p className="text-error-ink" data-repeat-problem>
              {messageText(problem)}
            </p>
          ) : (
            rule && (
              <>
                <p className="font-semibold" data-repeat-text>
                  {repeatText(
                    {
                      rule,
                      startTime: timing.startTime,
                      allDay: timing.allDay,
                      startsOn: timing.startsOn,
                      kind: textKind(kind),
                    },
                    words,
                  )}
                </p>
                <p className="text-muted">{t("repeat.next")}</p>
                <ul className="text-muted" data-repeat-next>
                  {preview.map((visit) => (
                    <li key={visit.day}>{visitLabel(visit, timing.allDay, words)}</li>
                  ))}
                </ul>
              </>
            )
          )}
        </div>
      )}
    </div>
  );
}

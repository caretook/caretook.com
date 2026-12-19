import type { Dispatch, SetStateAction } from "react";
import type { FieldIssue } from "~/lib/core/api";
import type { LocalPass } from "~/lib/medications/medicationPasses.sync";
import type { TimeRow } from "~/lib/medications/scheduleSlots";

import { X } from "lucide-react";
import { useId } from "react";
import { Link } from "react-router";
import { clockText } from "@caretook/data/domain";
import { medications } from "@caretook/data/i18n";
import { MEDICATION_LIMITS, passLabel, passTimingText } from "@caretook/data/schema";
import {
  ADD_ROW_LOOK,
  AddRow,
  Button,
  CheckField,
  EmptyState,
  Field,
  IconButton,
  LINK,
  TimeSelect,
} from "~/components/ui";
import { currentHourTime } from "~/lib/core/timeOfDay";
import { useMessageText } from "~/lib/i18n/errorText";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { FIELD, passAmountField } from "~/lib/medications/medicationFormData";

const issueFor = (issues: FieldIssue[], path: string) => issues.find((i) => i.path === path)?.message;

/** Ticked passes by id, each with its amount ("" for the usual dose). */
export type TickedPasses = Record<string, { amount: string }>;

/**
 * At set times' slots (inside `ScheduleFields`' overlay): the group's live
 * passes to tick, each with an amount when it differs from the usual dose,
 * then times of their own ("Add another time"), each with its own amount. Up
 * to 8 in all. The state is the caller's, so its summary reads it.
 */
export function SetTimesFields({
  live,
  ticked,
  setTicked,
  times,
  setTimes,
  placeholder,
  passesHref,
  zone,
  issues,
}: {
  /** The group's live passes, and any ticked one with a clock time deleted since the form opened (unticked, it goes). */
  live: readonly LocalPass[];
  ticked: TickedPasses;
  setTicked: Dispatch<SetStateAction<TickedPasses>>;
  times: readonly TimeRow[];
  setTimes: Dispatch<SetStateAction<TimeRow[]>>;
  /** The amounts' placeholder: the usual dose as typed. */
  placeholder: string;
  passesHref: string;
  /** The recipient's zone: a new time starts at their current hour. */
  zone: string;
  issues: FieldIssue[];
}) {
  const t = useText(medications);
  const words = useWords();
  const said = useMessageText();
  const id = useId();
  const timesError = issueFor(issues, "schedule.times");
  const passesError = issueFor(issues, "schedule.passes");
  const count = Object.keys(ticked).length + times.length;

  const setTime = (key: number, change: Partial<TimeRow>) =>
    setTimes((all) => all.map((t) => (t.key === key ? { ...t, ...change } : t)));

  return (
    <>
      <fieldset
        className="fieldset"
        aria-labelledby={`${id}-passes`}
        aria-describedby={passesError ? `${id}-passes-error` : undefined}
        aria-invalid={passesError ? true : undefined}
        data-schedule-passes
      >
        <div className="flex items-baseline justify-between gap-2">
          <span id={`${id}-passes`} className="fieldset-legend">
            {t("schedule.passes")}
          </span>
          <Link to={passesHref} className={`${LINK} text-sm`} data-manage-passes>
            {t("schedule.managePasses")}
          </Link>
        </div>
        {live.length === 0 ? (
          <EmptyState>{t("schedule.noPasses")}</EmptyState>
        ) : (
          <ul className="space-y-1.5">
            {live.map((pass) => {
              const slot = ticked[pass.id];
              const amountError = issueFor(issues, `schedule.passes.${pass.id}.amount`);
              return (
                <li
                  key={pass.id}
                  className="flex flex-wrap items-start gap-x-3 gap-y-1"
                  data-pass-slot={pass.id}
                >
                  <CheckField
                    className="min-h-10 min-w-40 content-center"
                    label={
                      <>
                        <span className="font-medium">{passLabel(pass, words)}</span>{" "}
                        <span className="text-muted">
                          {passTimingText(pass.timing, words) ?? clockText(pass.time, words)}
                        </span>
                      </>
                    }
                    name={FIELD.passId}
                    value={pass.id}
                    checked={!!slot}
                    disabled={!slot && count >= MEDICATION_LIMITS.scheduleTimes}
                    onChange={(e) => {
                      const on = e.target.checked;
                      setTicked((all) =>
                        on
                          ? { ...all, [pass.id]: { amount: "" } }
                          : Object.fromEntries(Object.entries(all).filter(([key]) => key !== pass.id)),
                      );
                    }}
                  />
                  {slot && (
                    <Field
                      label={t("schedule.passAmount", { pass: passLabel(pass, words) })}
                      labelHidden
                      className="w-44"
                      error={amountError}
                      kind="input"
                    >
                      {(control) => (
                        <input
                          {...control}
                          name={passAmountField(pass.id)}
                          maxLength={MEDICATION_LIMITS.doseAmount}
                          placeholder={placeholder}
                          autoComplete="off"
                          value={slot.amount}
                          onChange={(e) =>
                            setTicked((all) => ({ ...all, [pass.id]: { amount: e.target.value } }))
                          }
                        />
                      )}
                    </Field>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {passesError && (
          <p id={`${id}-passes-error`} className="text-error-ink text-sm">
            {said(passesError)}
          </p>
        )}
      </fieldset>

      <fieldset
        className="fieldset"
        aria-labelledby={`${id}-times`}
        aria-describedby={timesError ? `${id}-times-error` : undefined}
        aria-invalid={timesError ? true : undefined}
        data-schedule-times
      >
        <span id={`${id}-times`} className="fieldset-legend">
          {live.length ? t("schedule.otherTimes") : t("schedule.timesEachDay")}
        </span>
        {times.length > 0 && (
          <ul className="space-y-1.5">
            {times.map((time, index) => (
              <li key={time.key} className="flex flex-wrap items-start gap-x-1 gap-y-1" data-time-slot>
                <TimeSelect
                  label={t("schedule.time", { number: index + 1 })}
                  labelHidden
                  name={FIELD.time}
                  className="w-44"
                  timeZone={zone}
                  error={issueFor(issues, `schedule.times.${index}`)}
                  value={time.value}
                  onChange={(value) => setTime(time.key, { value })}
                />
                <Field
                  label={t("schedule.timeAmount", { number: index + 1 })}
                  labelHidden
                  className="w-44"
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
                      onChange={(e) => setTime(time.key, { amount: e.target.value })}
                    />
                  )}
                </Field>
                <IconButton
                  label={t("schedule.removeTime", { number: index + 1 })}
                  icon={X}
                  className="mt-1.5"
                  onPress={() => setTimes((all) => all.filter((t) => t.key !== time.key))}
                />
              </li>
            ))}
          </ul>
        )}
        {count < MEDICATION_LIMITS.scheduleTimes && (
          <AddRow ruled={times.length > 0}>
            <Button
              {...ADD_ROW_LOOK}
              onClick={() =>
                setTimes((all) => [
                  ...all,
                  {
                    key: Math.max(-1, ...all.map((t) => t.key)) + 1,
                    value: currentHourTime(zone),
                    amount: "",
                  },
                ])
              }
              data-add-time=""
            >
              {live.length ? t("schedule.addAnother") : t("schedule.addTime")}
            </Button>
          </AddRow>
        )}
        {timesError && (
          <p id={`${id}-times-error`} className="text-error-ink text-sm">
            {said(timesError)}
          </p>
        )}
      </fieldset>
    </>
  );
}

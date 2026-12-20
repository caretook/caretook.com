import type { Dispatch, SetStateAction } from "react";
import type { FieldIssue } from "~/lib/core/api";
import type { LocalPass } from "~/lib/medications/medicationPasses.sync";
import type { TimeRow } from "~/lib/medications/scheduleSlots";

import { useId, useState } from "react";
import { clockText } from "@caretook/data/domain";
import { medications } from "@caretook/data/i18n";
import { MEDICATION_LIMITS, MEDICATION_PASS_LIMITS, passLabel, passTimingText } from "@caretook/data/schema";
import { ADD_ROW_LOOK, AddRow, Button, CheckField, EmptyState, Field } from "~/components/ui";
import { FIELD_HELP } from "~/components/ui/styles";
import { currentHourTime } from "~/lib/core/timeOfDay";
import { useMessageText } from "~/lib/i18n/errorText";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { FIELD, issueFor, passAmountField } from "~/lib/medications/medicationFormData";
import { TimeSlotRow } from "./TimeSlotRow";

/** Ticked passes by id, each with its amount ("" for the usual dose). */
export type TickedPasses = Record<string, { amount: string }>;

/**
 * At set times' slots (in `ScheduleFields`), one Times list: the group's live
 * passes to tick, each with an amount when it differs from the usual dose,
 * then added times (`TimeSlotRow`), each with its own amount and, optionally,
 * a name, which makes it a med time for the group when the medication is
 * saved. Up to 8 in all. The state is the caller's, so it outlasts these fields.
 */
export function SetTimesFields({
  live,
  ticked,
  setTicked,
  times,
  setTimes,
  placeholder,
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
  // The row whose name was typed last keeps its box while it's cleared to retype, even in a full group.
  const [naming, setNaming] = useState<number | null>(null);
  const isNamed = (time: TimeRow) => time.name.trim() !== "";
  const roomToName =
    live.filter((p) => !p.deletedAt).length + times.filter(isNamed).length < MEDICATION_PASS_LIMITS.live;
  const canName = (time: TimeRow) => roomToName || isNamed(time) || time.key === naming;
  const errorIds = [passesError && `${id}-passes-error`, timesError && `${id}-times-error`].filter(Boolean);

  const setTime = (key: number, change: Partial<TimeRow>) =>
    setTimes((all) => all.map((t) => (t.key === key ? { ...t, ...change } : t)));

  return (
    <fieldset
      className="fieldset"
      aria-labelledby={`${id}-times`}
      aria-describedby={errorIds.join(" ") || undefined}
      aria-invalid={errorIds.length ? true : undefined}
      data-schedule-times
    >
      <span id={`${id}-times`} className="fieldset-legend">
        {t("schedule.times")}
      </span>
      {live.length === 0 ? (
        <EmptyState>{t("schedule.noPasses")}</EmptyState>
      ) : (
        <ul className="space-y-1.5">
          {live.map((pass) => {
            const slot = ticked[pass.id];
            const amountError = issueFor(issues, `schedule.passes.${pass.id}.amount`);
            return (
              <li key={pass.id} className="flex items-start gap-x-3" data-pass-slot={pass.id}>
                <CheckField
                  className="min-h-10 min-w-0 grow content-center"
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
                    className="w-36 shrink-0"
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
      {times.length > 0 && (
        <ul className="mt-1 space-y-3">
          {times.map((time, index) => (
            <TimeSlotRow
              key={time.key}
              time={time}
              index={index}
              placeholder={placeholder}
              zone={zone}
              issues={issues}
              canName={canName(time)}
              nameHelpId={`${id}-name-help`}
              onChange={(change) => {
                if (change.name !== undefined) setNaming(time.key);
                setTime(time.key, change);
              }}
              onRemove={() => {
                // The next row added can take this key.
                if (naming === time.key) setNaming(null);
                setTimes((all) => all.filter((t) => t.key !== time.key));
              }}
            />
          ))}
        </ul>
      )}
      {times.some(canName) && (
        <p id={`${id}-name-help`} className={`${FIELD_HELP} text-xs`}>
          {t("schedule.nameHelp")}
        </p>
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
                  name: "",
                },
              ])
            }
            data-add-time=""
          >
            {t("schedule.addTime")}
          </Button>
        </AddRow>
      )}
      {timesError && (
        <p id={`${id}-times-error`} className="text-error-ink text-sm">
          {said(timesError)}
        </p>
      )}
    </fieldset>
  );
}

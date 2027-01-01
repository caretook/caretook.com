import type { UnitChoices } from "../timeline/vitals";
import type { AssistantAction } from "./assistantActions";

import { nutritionDetailsOf } from "./assistantActions";
import { dateTimeFormat } from "../../../domain/core/dateFormat";
import { dayLabel } from "../../../domain/core/dayLabel";
import { common } from "../../../i18n/en/common";
import { planText } from "../../../i18n/en/planText";
import { vitalText } from "../../../i18n/en/vitalText";
import { ENGLISH, listWords, type Words } from "../../../i18n/words";
import { doseText } from "../medications/medicationDisplay";
import { medicationTitle, type TitledMedication } from "../medications/medicationIngredients";
import { dueText, todoRepeatLine } from "../../../domain/todos/todoDisplay";
import { isKnownReading } from "../timeline/vitals";
import { labResultLine } from "../timeline/labValueText";
import { formatReading } from "../timeline/vitalText";
import { nutritionLine, nutritionTitle } from "../timeline/nutritionText";

// The wording of a quick-entry card: what an assistant action will save, in
// the app's own words (vitals' `formatReading`, `medicationTitle` and
// `doseText`, `dayLabel`), written in `words` (English unless given). Pure;
// web:unit tests it.

export type PreviewContext = {
  units: UnitChoices;
  now: Date;
  /** The group's medications and providers by id, for their names. */
  medications: ReadonlyMap<string, TitledMedication>;
  providers: ReadonlyMap<string, { name: string }>;
  /** The group's passes by id, with how many medications are still open in each today. */
  passes?: ReadonlyMap<string, { name: string; open?: number }>;
  /** For the date and time, when it isn't the words' own. */
  locale?: string;
  /** The zone times read in (the device's, by default). */
  timeZone?: string;
  /** The group's members by id, for a todo's assignee. */
  members?: ReadonlyMap<string, { name: string }>;
  /** The recipient's zone, which a todo's due day is in (else `timeZone`). */
  recipientTimeZone?: string;
};

export type ActionPreview = {
  /** The main line: "BP 130/85 mmHg, HR 72 bpm", "Pain 4", "Metformin 500 mg". */
  title: string;
  /** What else it says: a note, "Given 1 tablet", a place and providers. */
  detail: string | null;
  /** When: "Now", "7:30 AM", "Yesterday 9:00 PM", "Tuesday, Nov 24 2:00 PM", "Friday, Nov 20 · All day"; a todo's due ("Due Fri", "Due Mon · Repeats weekly on Monday"). */
  when: string;
};

/** Within this of now reads as "Now". */
const NOW_WINDOW_MS = 2 * 60_000;

const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** When an action is dated, relative to `now`, in the viewer's zone. */
export const whenText = (
  iso: string,
  {
    now,
    locale,
    timeZone = deviceZone(),
    allDay = false,
  }: Pick<PreviewContext, "now" | "locale" | "timeZone"> & {
    allDay?: boolean;
  },
  words: Words = ENGLISH,
): string => {
  const t = words.of(vitalText);
  const say = words.of(common);
  const written = locale ?? words.locale;
  const at = new Date(iso).getTime();
  if (!allDay && Math.abs(at - now.getTime()) <= NOW_WINDOW_MS) return t("when.now");
  const today = say("time.today");
  const day = dayLabel(iso, timeZone, now, written, {
    today,
    yesterday: say("time.yesterday"),
    tomorrow: say("time.tomorrow"),
  });
  if (allDay) return t("when.allDay", { day });
  const time = dateTimeFormat(written, { hour: "numeric", minute: "2-digit", timeZone }).format(at);
  return day === today ? time : t("when.at", { day, time });
};

const joined = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" · ") || null;

/** "with Dr. Lee and Riverside Dialysis": the providers a note or event names, by their names. */
const withText = (ids: readonly string[], context: PreviewContext, words: Words) => {
  const names = ids.map((id) => context.providers.get(id)?.name).filter((n): n is string => !!n);
  return names.length ? words.of(vitalText)("preview.with", { names: listWords(names, words) }) : null;
};

/** A card's words for one action. */
export const actionPreview = (
  action: AssistantAction,
  context: PreviewContext,
  words: Words = ENGLISH,
): ActionPreview => {
  const t = words.of(vitalText);
  if (action.type === "addTodo") {
    // "Todo · Due Fri", "Call pharmacy", "Sam Rivera"; a repeat says so after
    // the due: "Todo · Due Mon · Repeats weekly on Monday".
    const zone = context.recipientTimeZone ?? context.timeZone ?? deviceZone();
    const due = { dueOn: action.dueOn ?? null, dueTime: action.dueTime ?? null, doneAt: null };
    const dueLine = dueText(due, context.now, zone, words) ?? words.of(planText)("todo.noDue");
    const repeats = todoRepeatLine(
      { repeatRule: action.repeatRule ?? null, repeatStartsOn: action.dueOn },
      words,
    );
    return {
      title: action.title,
      detail: (action.assigneeId && context.members?.get(action.assigneeId)?.name) || null,
      when: repeats ? t("when.dueRepeats", { due: dueLine, repeats }) : dueLine,
    };
  }
  const when = whenText(
    action.occurredAt,
    {
      ...context,
      allDay: (action.type === "addEvent" || action.type === "addLabResults") && !!action.allDay,
    },
    words,
  );
  switch (action.type) {
    case "logVital":
      return {
        title: action.readings
          .filter(isKnownReading)
          .map((r) => formatReading(r, context.units, words))
          .join(", "),
        detail: action.note ?? null,
        when,
      };
    case "logSymptom":
      return {
        title: action.severity != null ? `${action.name} ${action.severity}` : action.name,
        detail: action.note ?? null,
        when,
      };
    case "logNutrition": {
      // "Lunch", "Ate half · 600 kcal"; untitled, "Food" or "Drink".
      const details = nutritionDetailsOf(action);
      return {
        title: nutritionTitle({ title: action.title, details }, words),
        detail: joined(nutritionLine(details, context.units, words), action.note),
        when,
      };
    }
    case "logDose": {
      const medication = context.medications.get(action.medicationId);
      return {
        title: medication ? medicationTitle(medication) : t("preview.medication"),
        detail: joined(doseText(action, words), action.note),
        when,
      };
    }
    case "givePass": {
      const pass = context.passes?.get(action.passId);
      return {
        title: pass ? t("preview.pass", { pass: pass.name }) : t("preview.medications"),
        detail: pass?.open ? t("preview.givenAllOf", { count: pass.open }) : t("preview.givenAll"),
        when,
      };
    }
    case "addNote":
      return {
        title: action.title?.trim() || action.text,
        detail: joined(action.title ? action.text : null, withText(action.providerIds, context, words)),
        when,
      };
    case "addEvent":
      return {
        title: action.title,
        detail: joined(action.text, action.place, withText(action.providerIds, context, words)),
        when,
      };
    case "addLabResults": {
      // Each result as its entry's page shows it: "Sodium 131 mmol/L, Low · Potassium 4.1".
      const results = joined(...(action.results ?? []).map((result) => labResultLine(result, words)));
      const [title, ...rest] = [action.title?.trim(), results, action.text].filter(Boolean);
      return {
        title: title ?? "",
        detail: joined(...rest, withText(action.providerIds, context, words)),
        when,
      };
    }
  }
};

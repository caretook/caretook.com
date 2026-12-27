import type { FieldIssue } from "~/lib/core/api";
import type { IntervalAnchors } from "~/lib/medications/medicationFormData";
import type { LocalPass } from "~/lib/medications/medicationPasses.sync";
import type { MedicationSchedule } from "@caretook/data/schema";

import { Fragment, useEffect, useState } from "react";
import { medications } from "@caretook/data/i18n";
import { ChoiceGroup, Collapse } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { localTimeZone } from "~/lib/core/format";
import { useText } from "~/lib/i18n/useText";
import { FIELD, issueFor, passAmountField } from "~/lib/medications/medicationFormData";
import { initialSlots } from "~/lib/medications/scheduleSlots";
import { AsNeededFields } from "./AsNeededFields";
import { IntervalFields } from "./IntervalFields";
import { SetTimesFields } from "./SetTimesFields";

type ScheduleType = MedicationSchedule["type"];

const TYPES = ["scheduled", "interval", "asNeeded", "unknown"] as const satisfies readonly ScheduleType[];

/**
 * The schedule: a new medication starts as needed (an existing one keeps its
 * own); at set times every day (in the recipient's time zone), every few
 * hours (`IntervalFields`, inline), as needed (with an optional
 * most-in-a-day and least hours between doses) or unknown (no fields). Choosing At set times unfolds, in
 * place, the group's passes to tick and times of their own (`SetTimesFields`). Its content renders only
 * while At set times is chosen, so nothing hidden is posted; the ticks, times and amounts are kept here,
 * so choosing another schedule and back keeps them. The shared schema's messages show on the rows ("List
 * each time once"), and the maximum ("At most 24 in 24 hours").
 */
export function ScheduleFields({
  initial,
  passes,
  dose,
  issues,
  zoneNote,
  intervalAnchors = null,
  onSettled,
}: {
  initial: MedicationSchedule | null;
  /** The group's passes, deleted ones too (`useSchedulePasses`). */
  passes: readonly LocalPass[];
  /** The usual dose as typed: the amounts' placeholder. */
  dose: string;
  issues: FieldIssue[];
  /** "Times are in Los Angeles time", when the device is in another zone. */
  zoneNote: string | null;
  /** Editing: what Every few hours' Next dose at starts from (`intervalAnchors`). */
  intervalAnchors?: IntervalAnchors | null;
  /** The fields stand in the form as last changed, by a button too, which sends no input event. */
  onSettled?: () => void;
}) {
  const t = useText(medications);
  // After every render: what the fields post stands in the form by then.
  useEffect(() => onSettled?.());
  const [type, setType] = useState<ScheduleType>(initial?.type ?? "asNeeded");
  const [start] = useState(() => initialSlots(initial, passes, dose));
  const [ticked, setTicked] = useState(start.passes);
  // Each row keeps its key as rows come and go, so typing stays in its field.
  const [times, setTimes] = useState(start.times);
  // Schedule times are the recipient's, so a new one starts at their current hour.
  const zone = useGroup().recipient?.timeZone ?? localTimeZone();
  // A ticked pass deleted since the form opened stays while it's ticked. One with a clock time is a slot like a
  // live one's, listed so it can be unticked, and the save makes it a time of its own. One every
  // few hours or as needed can't be beside another slot: it's sent as it was (hidden inputs), and the save gives
  // the medication its rule, only with nothing else chosen. With another slot chosen, that's the schedule.
  const listed = passes.filter((p) => !p.deletedAt || (!p.timing && ticked[p.id]));
  const everyDay = zoneNote ? t("schedule.everyDayZone", { note: zoneNote }) : t("schedule.everyDay");
  const chosen = times.length > 0 || listed.some((p) => ticked[p.id]);
  const deleted =
    chosen || start.unknown.length ? [] : passes.filter((p) => p.deletedAt && p.timing && ticked[p.id]);
  const kept = deleted.map((p) => ({ passId: p.id, amount: ticked[p.id]?.amount.trim() || undefined }));

  return (
    <div className="space-y-1" data-schedule>
      <ChoiceGroup
        name={FIELD.scheduleType}
        label={t("schedule.title")}
        options={TYPES.map((value) => ({ value, label: t(`schedule.${value}`) }))}
        value={type}
        onChange={setType}
        error={issueFor(issues, "schedule")}
        required
      />
      <Collapse open={type === "scheduled"} data-schedule-inline="">
        {type === "scheduled" && (
          <div className="space-y-1 pt-1">
            <p className="text-muted text-sm">{everyDay}</p>
            <SetTimesFields
              live={listed}
              ticked={ticked}
              setTicked={setTicked}
              times={times}
              setTimes={setTimes}
              placeholder={dose.trim() || t("schedule.usualDose")}
              zone={zone}
              issues={issues}
            />
            {start.unknown.map((passId) => (
              // A pass this device doesn't have yet: kept as it is.
              <input key={passId} type="hidden" name={FIELD.passId} value={passId} />
            ))}
            {kept.map((slot) => (
              <Fragment key={slot.passId}>
                <input type="hidden" name={FIELD.passId} value={slot.passId} />
                <input type="hidden" name={passAmountField(slot.passId)} value={slot.amount ?? ""} />
              </Fragment>
            ))}
          </div>
        )}
      </Collapse>
      {type === "interval" ? (
        <IntervalFields
          initial={initial?.type === "interval" ? initial : null}
          issuePath="schedule"
          anchors={intervalAnchors}
          zone={zone}
          issues={issues}
          onSettled={onSettled}
        />
      ) : type === "asNeeded" ? (
        <AsNeededFields
          initial={initial?.type === "asNeeded" ? initial : null}
          issuePath="schedule"
          issues={issues}
        />
      ) : null}
    </div>
  );
}

import type { FieldIssue } from "~/lib/core/api";
import type { IntervalAnchors } from "~/lib/medications/medicationFormData";
import type { PassTimingChoice } from "./passActions";
import type { LocalPass } from "~/lib/medications/medicationPasses.sync";

import { useState } from "react";
import { AsNeededFields, IntervalFields } from "~/components/medications";
import { isIntervalTiming } from "@caretook/data/schema";
import { ChoiceGroup, TimeSelect } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { localTimeZone } from "~/lib/core/format";
import { PASS_FIELD, PASS_TIMINGS } from "./passActions";

const TIMING_LABEL: Record<PassTimingChoice, string> = {
  clock: "At a time",
  interval: "Every few hours",
  asNeeded: "As needed",
};

const INTERVAL_PATHS = ["timing.everyMinutes", "timing.from", "timing.startsAt"];

const AS_NEEDED_PATHS = ["timing.maxPerDay", "timing.minMinutes"];

/** The issues `PassWhen` shows on a field of its own. */
export const WHEN_PATHS = ["time", ...INTERVAL_PATHS, ...AS_NEEDED_PATHS];

/**
 * When a pass is given: at a time, every few hours or as needed (with its
 * most in a day and least hours apart; its time stays the one in At a time).
 * All stay mounted, so
 * switching keeps what was typed in each, and a time posts with its choice: a
 * save never sends one without saying which it is (an edit that changed neither
 * sends neither: `changedForm`). An edit starts on the pass's own kind; an interval
 * one's time starts empty, as its stored one is stale.
 */
export function PassWhen({
  pass,
  anchors,
  zoneNote,
  issues,
}: {
  pass?: LocalPass;
  anchors: IntervalAnchors | null;
  zoneNote: string | null;
  issues: FieldIssue[];
}) {
  // A pass's time is the recipient's, so a new one starts at their current hour.
  const timeZone = useGroup().recipient?.timeZone ?? undefined;
  const timing = pass?.timing ?? null;
  const [choice, setChoice] = useState<PassTimingChoice>(timing?.type ?? "clock");
  const rule = isIntervalTiming(timing) ? timing : null;
  return (
    <>
      <ChoiceGroup
        name={PASS_FIELD.timing}
        label="When"
        options={PASS_TIMINGS.map((value) => ({ value, label: TIMING_LABEL[value] }))}
        value={choice}
        onChange={setChoice}
        required
      />
      {pass && (
        <p className="text-muted text-sm" data-pass-changes>
          Every medication in {pass.name} changes with it.
        </p>
      )}
      <div hidden={choice !== "clock"}>
        <TimeSelect
          label="Time"
          name={PASS_FIELD.time}
          className="max-w-44"
          timeZone={timeZone}
          defaultValue={rule ? undefined : pass?.time}
          optional={!!rule}
          help={zoneNote ?? undefined}
          error={issues.find((i) => i.path === "time")?.message}
          required
        />
      </div>
      <div hidden={choice !== "interval"}>
        <IntervalFields
          initial={rule}
          issuePath="timing"
          anchors={anchors}
          zone={timeZone ?? localTimeZone()}
          zoneNote={zoneNote}
          issues={issues}
        />
      </div>
      <div hidden={choice !== "asNeeded"}>
        <AsNeededFields
          initial={timing?.type === "asNeeded" ? timing : null}
          issuePath="timing"
          issues={issues}
        />
      </div>
    </>
  );
}

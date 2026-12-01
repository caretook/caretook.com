import type { ActionResult, FieldIssue } from "~/lib/core/api";
import type { PassTimingChoice } from "./passActions";
import type { LocalPass } from "~/lib/medications/medicationPasses.sync";

import { MEDICATION_PASS_LIMITS } from "@caretook/data/schema";
import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";
import { IntervalFields } from "~/components/medications";
import { ChoiceGroup, Field, FormFooter, Message, TimeSelect } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { localTimeZone } from "~/lib/core/format";
import { PASS_FIELD, PASS_TIMINGS } from "./passActions";

const issueFor = (issues: FieldIssue[], path: string) => issues.find((i) => i.path === path)?.message;

const TIMING_LABEL: Record<PassTimingChoice, string> = { clock: "At a time", interval: "Every few hours" };

const INTERVAL_PATHS = ["timing.everyMinutes", "timing.from", "timing.startsAt"];

/**
 * Add a pass: a name, and when it's given, at a time or every few hours (both
 * stay mounted, so switching keeps what was typed in each). Or edit one: its
 * name and time, or an interval one's name alone. A save closes the sheet; a
 * refusal (a taken name, a bad time) shows on its field, else as the form's
 * message, and takes focus there. The write is local, so it works offline.
 */
export function PassForm({
  pass,
  zoneNote,
  onDone,
  onCancel,
}: {
  /** Editing this pass; omit to add one. */
  pass?: LocalPass;
  /** "Times are Los Angeles time", when the device is in another zone. */
  zoneNote: string | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const fetcher = useFetcher<ActionResult>();
  // A pass's time is the recipient's, so a new one starts at their current hour.
  const timeZone = useGroup().recipient?.timeZone ?? undefined;
  const [timing, setTiming] = useState<PassTimingChoice>("clock");
  const formRef = useRef<HTMLFormElement>(null);
  const messageRef = useRef<HTMLDivElement>(null);
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const issues = result && !result.ok ? result.issues : [];
  const busy = fetcher.state !== "idle";

  const handled = useRef<ActionResult | undefined>(undefined);
  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data || handled.current === fetcher.data) return;
    handled.current = fetcher.data;
    if (fetcher.data.ok) onDone();
    else
      (formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? messageRef.current)?.focus();
  }, [fetcher.state, fetcher.data, onDone]);

  const hasTime = !pass?.timing;
  const shown = ["name", ...(hasTime ? ["time"] : []), ...(pass ? [] : INTERVAL_PATHS)];
  const unshown = issues.filter((i) => !shown.includes(i.path));
  const general =
    result && !result.ok && (issues.length === 0 || unshown.length > 0)
      ? (unshown[0]?.message ?? result.error)
      : undefined;

  return (
    <fetcher.Form method="post" ref={formRef} className="space-y-1" noValidate data-pass-form>
      <input type="hidden" name={PASS_FIELD.intent} value={pass ? "update" : "create"} />
      {pass && <input type="hidden" name={PASS_FIELD.passId} value={pass.id} />}
      <Field label="Name" error={issueFor(issues, "name")} kind="input" required>
        {(control) => (
          <input
            {...control}
            name={PASS_FIELD.name}
            defaultValue={pass?.name ?? ""}
            maxLength={MEDICATION_PASS_LIMITS.name}
            placeholder="e.g. Noon"
            autoComplete="off"
          />
        )}
      </Field>
      {!pass && (
        <ChoiceGroup
          name={PASS_FIELD.timing}
          label="When"
          options={PASS_TIMINGS.map((value) => ({ value, label: TIMING_LABEL[value] }))}
          value={timing}
          onChange={setTiming}
          required
        />
      )}
      {hasTime && (
        <div hidden={timing !== "clock"}>
          <TimeSelect
            label="Time"
            name={PASS_FIELD.time}
            className="max-w-44"
            timeZone={timeZone}
            defaultValue={pass?.time}
            help={
              pass
                ? `Every medication in ${pass.name} moves with it.${zoneNote ? ` ${zoneNote}.` : ""}`
                : (zoneNote ?? undefined)
            }
            error={issueFor(issues, "time")}
            required
          />
        </div>
      )}
      {!pass && (
        <div hidden={timing !== "interval"}>
          <IntervalFields
            initial={null}
            issuePath="timing"
            anchors={null}
            zone={timeZone ?? localTimeZone()}
            zoneNote={zoneNote}
            issues={issues}
          />
        </div>
      )}
      {general && (
        <div ref={messageRef} tabIndex={-1} className="outline-none">
          <Message tone="error">{general}</Message>
        </div>
      )}
      <FormFooter
        submitLabel={pass ? "Save" : "Add med time"}
        busy={busy}
        cancel={{ label: "Cancel", onCancel }}
      />
    </fetcher.Form>
  );
}

import type { ActionResult, FieldIssue } from "~/lib/core/api";
import type { IntervalAnchors } from "~/lib/medications/medicationFormData";
import type { LocalPass } from "~/lib/medications/medicationPasses.sync";

import { MEDICATION_PASS_LIMITS } from "@caretook/data/schema";
import { useEffect, useRef } from "react";
import { useFetcher } from "react-router";
import { Field, FormFooter, Message } from "~/components/ui";
import { PASS_FIELD } from "./passActions";
import { PassWhen, WHEN_PATHS } from "./PassWhen";

const issueFor = (issues: FieldIssue[], path: string) => issues.find((i) => i.path === path)?.message;

const SHOWN = ["name", ...WHEN_PATHS];

/**
 * Add a pass, or edit one: a name, and when it's given (`PassWhen`). A save
 * closes the sheet; a refusal (a taken name, a bad time, a medication with
 * other times) shows on its field, else as the form's message, and takes focus
 * there. The write is local, so it works offline.
 */
export function PassForm({
  pass,
  anchors = null,
  zoneNote,
  onDone,
  onCancel,
}: {
  /** Editing this pass; omit to add one. */
  pass?: LocalPass;
  /** What its Next dose at starts from (editing), as of when the sheet opened. */
  anchors?: IntervalAnchors | null;
  /** "Times are Los Angeles time", when the device is in another zone. */
  zoneNote: string | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const fetcher = useFetcher<ActionResult>();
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

  const unshown = issues.filter((i) => !SHOWN.includes(i.path));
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
      <PassWhen pass={pass} anchors={anchors} zoneNote={zoneNote} issues={issues} />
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

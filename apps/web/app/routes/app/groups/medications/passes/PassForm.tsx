import type { ActionResult, FieldIssue } from "~/lib/core/api";
import type { IntervalAnchors } from "~/lib/medications/medicationFormData";
import type { LocalPass } from "~/lib/medications/medicationPasses.sync";
import type { LocalMedication } from "~/lib/medications/medications.sync";
import type { FormEvent } from "react";

import { common, medicationPages } from "@caretook/data/i18n";
import { MEDICATION_PASS_LIMITS } from "@caretook/data/schema";
import { useEffect, useRef } from "react";
import { useFetcher } from "react-router";
import { Field, FormFooter, Message, unfinishedDay } from "~/components/ui";
import { useSaveOnce } from "~/lib/core/useSaveOnce";
import { useText } from "~/lib/i18n/useText";
import { changedForm, PASS_FIELD, shownInForm } from "./passActions";
import { PassMedicationsField } from "./PassMedicationsField";
import { PassWhen, SHOWN_WHEN, WHEN_PATHS } from "./PassWhen";

const issueFor = (issues: FieldIssue[], path: string) => issues.find((i) => i.path === path)?.message;

const SHOWN = ["name", ...WHEN_PATHS];

const NONE: readonly LocalMedication[] = [];

/**
 * Add a pass, or edit one: a name, when it's given (`PassWhen`), and (editing)
 * its medications (`PassMedicationsField`). A save
 * closes the sheet; a refusal (a taken name, a bad time, a medication with
 * other times) shows on its field, else as the form's message, and takes focus
 * there. The write is local, so it works offline. An edit posts only what the
 * person changed from what the sheet opened with (`changedForm`), so one
 * opened before another device's change never writes the old value back.
 */
export function PassForm({
  pass,
  anchors = null,
  medications = NONE,
  others = NONE,
  canWrite = true,
  zoneNote,
  onDone,
  onCancel,
}: {
  /** Editing this pass; omit to add one. */
  pass?: LocalPass;
  /** What its Next dose at starts from (editing), as of when the sheet opened. */
  anchors?: IntervalAnchors | null;
  /** Editing: the current medications in it, and those that could join it (live). */
  medications?: readonly LocalMedication[];
  others?: readonly LocalMedication[];
  /** Whether its medications can be taken out and added. */
  canWrite?: boolean;
  /** "Times are in Los Angeles time", when the device is in another zone. */
  zoneNote: string | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const t = useText(medicationPages);
  const shared = useText(common);
  const fetcher = useFetcher<ActionResult>();
  const { submitOnce, saveOnce } = useSaveOnce(fetcher.state, fetcher.data);
  const formRef = useRef<HTMLFormElement>(null);
  const messageRef = useRef<HTMLDivElement>(null);
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const issues = result && !result.ok ? result.issues : [];
  const busy = fetcher.state !== "idle";

  const opened = useRef<ReturnType<typeof shownInForm>>(undefined);
  useEffect(() => {
    if (formRef.current) opened.current ??= shownInForm(new FormData(formRef.current));
  }, []);
  const submitChanged = (event: FormEvent<HTMLFormElement>) => {
    // Only the choice on show: a blank part under a hidden one isn't being saved.
    if (unfinishedDay(event.currentTarget.querySelector(SHOWN_WHEN))) return event.preventDefault();
    // Adding posts the whole form, as the form itself does.
    if (!pass || !opened.current) return submitOnce()(event);
    event.preventDefault();
    const form = changedForm(new FormData(event.currentTarget), opened.current);
    saveOnce(() => void fetcher.submit(form, { method: "post" }));
  };

  const handled = useRef<ActionResult | undefined>(undefined);
  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data || handled.current === fetcher.data) return;
    handled.current = fetcher.data;
    if (fetcher.data.ok) onDone();
    // A mark left under a hidden choice can't take focus.
    else
      (
        formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]:not([hidden] *)') ??
        messageRef.current
      )?.focus();
  }, [fetcher.state, fetcher.data, onDone]);

  const unshown = issues.filter((i) => !SHOWN.includes(i.path));
  const general =
    result && !result.ok && (issues.length === 0 || unshown.length > 0)
      ? (unshown[0]?.message ?? result.error)
      : undefined;

  return (
    <fetcher.Form
      method="post"
      ref={formRef}
      onSubmit={submitChanged}
      className="space-y-1"
      noValidate
      data-pass-form
    >
      <input type="hidden" name={PASS_FIELD.intent} value={pass ? "update" : "create"} />
      {pass && <input type="hidden" name={PASS_FIELD.passId} value={pass.id} />}
      <Field label={t("passes.name")} error={issueFor(issues, "name")} kind="input" required>
        {(control) => (
          <input
            {...control}
            name={PASS_FIELD.name}
            defaultValue={pass?.name ?? ""}
            maxLength={MEDICATION_PASS_LIMITS.name}
            placeholder={t("passes.nameHint")}
            autoComplete="off"
          />
        )}
      </Field>
      <PassWhen pass={pass} anchors={anchors} zoneNote={zoneNote} issues={issues} saved={!!result?.ok} />
      {pass && (
        <PassMedicationsField
          passName={pass.name}
          medications={medications}
          others={others}
          canWrite={canWrite}
        />
      )}
      {general && (
        <div ref={messageRef} tabIndex={-1} className="outline-none">
          <Message tone="error">{general}</Message>
        </div>
      )}
      <FormFooter
        submitLabel={pass ? shared("actions.save") : t("passes.add")}
        busy={busy}
        cancel={{ label: shared("kit.cancel"), onCancel }}
      />
    </fetcher.Form>
  );
}

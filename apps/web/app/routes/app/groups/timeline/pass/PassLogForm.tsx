import type { DoseDetails } from "@caretook/data/schema";
import type { DoseChoice } from "~/lib/medications/medicationTimeline.sync";

import { useState } from "react";
import { useFetcher } from "react-router";
import { common, timelineForms } from "@caretook/data/i18n";
import { MEDICATION_LIMITS } from "@caretook/data/schema";
import { Button, ChoiceGroup, Field, FormFooter, Message } from "~/components/ui";
import { DateTimeField } from "~/components/ui/date";
import { useSaveOnce } from "~/lib/core/useSaveOnce";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { medicationLabel } from "~/lib/medications/medicationEntries";
import { doseStatusOptions } from "../doseFormData";
import { issueForIn } from "../formIssues";
import { useEntryFormSave } from "../useEntryFormSave";
import { addableMedications, doseField, DOSE_IDS_FIELD } from "./passSheet";

/** One dose as the sheet shows it. */
export type PassLogDose = {
  id: string;
  occurredAt: string;
  medicationName: string;
  details: DoseDetails;
};

/**
 * The pass sheet's form: each dose's status, amount, time and note, saved
 * together (`intent=save`); "Add a medication" (a given dose in the same
 * round, `intent=add`, at once); and "Delete this log", at once with no
 * confirm (`intent=delete`; its toast has Undo). New doses (added here or on another device) appear as
 * they arrive; edits already typed in the others stay.
 */
export function PassLogForm({
  doses,
  choices,
  onDone,
  onCancel,
}: {
  doses: PassLogDose[];
  /** The group's current medications, as the Dose sheet offers them. */
  choices: DoseChoice[];
  onDone: () => void;
  onCancel: () => void;
}) {
  const t = useText(timelineForms);
  const kit = useText(common);
  const words = useWords();
  const { Form, submitOnce, formRef, busy, result, issues } = useEntryFormSave({ adding: false, onDone });
  const issueFor = (path: string) => issueForIn(words, issues, path);
  const adder = useFetcher<{ ok: boolean; error?: string }>();
  const { submitOnce: addOnce } = useSaveOnce(adder.state, adder.data);
  const remover = useFetcher<{ ok: boolean; error?: string }>();
  // Each try's refusal is a new alert, even in the same words, so it's announced and the sheet's guard sees it.
  const [sideTry, setSideTry] = useState(0);
  const addable = addableMedications(choices, doses);
  const [adding, setAdding] = useState("");
  const toAdd = addable.find((c) => c.id === adding) ?? addable[0];
  const sideError =
    (adder.state === "idle" && adder.data && !adder.data.ok && adder.data.error) ||
    (remover.state === "idle" && remover.data && !remover.data.ok && remover.data.error) ||
    null;

  return (
    <div className="space-y-4">
      <Form
        method="post"
        ref={formRef}
        className="space-y-3"
        noValidate
        onSubmit={submitOnce()}
        data-pass-log-form
      >
        <input type="hidden" name="intent" value="save" />
        {doses.map((dose) => (
          <fieldset
            key={dose.id}
            className="rounded-box border-base-300 space-y-1 border p-3"
            data-pass-dose={dose.id}
            data-sheet-arrives=""
          >
            <legend className="px-1 font-semibold">{dose.medicationName}</legend>
            <input type="hidden" name={DOSE_IDS_FIELD} value={dose.id} data-sheet-aside="" />
            <ChoiceGroup
              name={doseField("status", dose.id)}
              label={t("fields.status")}
              required
              options={doseStatusOptions(words)}
              defaultValue={dose.details.status}
              error={issueFor(`${dose.id}.details.status`)}
            />
            <Field label={t("fields.amount")} kind="input" error={issueFor(`${dose.id}.details.amount`)}>
              {(control) => (
                <input
                  {...control}
                  name={doseField("amount", dose.id)}
                  maxLength={MEDICATION_LIMITS.doseAmount}
                  defaultValue={dose.details.amount ?? ""}
                />
              )}
            </Field>
            <DateTimeField
              name={doseField("occurredAt", dose.id)}
              label={t("fields.when")}
              required
              defaultValue={dose.occurredAt}
              error={issueFor(`${dose.id}.occurredAt`)}
            />
            <Field label={t("fields.note")} kind="textarea" error={issueFor(`${dose.id}.details.note`)}>
              {(control) => (
                <textarea
                  {...control}
                  name={doseField("note", dose.id)}
                  rows={1}
                  maxLength={MEDICATION_LIMITS.doseNote}
                  defaultValue={dose.details.note ?? ""}
                />
              )}
            </Field>
          </fieldset>
        ))}
        {result && !result.ok && (
          <Message tone="error">{issues.length ? t("pass.checkDoses") : result.error}</Message>
        )}
        <FormFooter
          submitLabel={t("actions.saveChanges")}
          busy={busy}
          busyLabel={kit("actions.saving")}
          cancel={{ label: kit("kit.cancel"), onCancel }}
        />
      </Form>

      {toAdd && (
        <adder.Form
          method="post"
          className="flex items-end gap-2"
          data-pass-log-add
          data-sheet-aside=""
          onSubmit={addOnce(() => setSideTry((n) => n + 1))}
        >
          <input type="hidden" name="intent" value="add" />
          <input type="hidden" name="amount" value={toAdd.dose ?? ""} />
          <Field label={t("pass.addLabel")} kind="select" className="min-w-0 flex-1">
            {(control) => (
              <select
                {...control}
                name="medicationId"
                value={toAdd.id}
                onChange={(e) => setAdding(e.target.value)}
              >
                {addable.map((c) => (
                  <option key={c.id} value={c.id}>
                    {medicationLabel(c, words)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Button type="submit" disabled={adder.state !== "idle"}>
            {t("pass.add")}
          </Button>
        </adder.Form>
      )}

      {sideError && (
        <Message key={sideTry} tone="error">
          {sideError}
        </Message>
      )}

      <Button
        variant="dangerQuiet"
        onClick={() => {
          setSideTry((n) => n + 1);
          void remover.submit({ intent: "delete" }, { method: "post" });
        }}
        disabled={remover.state !== "idle"}
        data-pass-log-delete=""
      >
        {t("pass.delete")}
      </Button>
    </div>
  );
}

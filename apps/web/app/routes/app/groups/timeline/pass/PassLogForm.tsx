import type { DoseDetails } from "@caretook/data/schema";
import type { DoseChoice } from "~/lib/medications/medicationTimeline.sync";

import { useEffect, useId, useRef, useState } from "react";
import { useFetcher } from "react-router";
import { Plus } from "lucide-react";
import { common, timelineForms } from "@caretook/data/i18n";
import { MEDICATION_LIMITS } from "@caretook/data/schema";
import { FilesMark } from "~/components/entry";
import { MedicationNameLine, type NamedMedication } from "~/components/medications";
import { Button, ChoiceGroup, Field, FormFooter, Message, unfinishedDay } from "~/components/ui";
import { DateTimeField } from "~/components/ui/date";
import { useSaveOnce } from "~/lib/core/useSaveOnce";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { choiceNames } from "~/lib/medications/medicationEntries";
import { doseStatusOptions } from "../doseFormData";
import { issueForIn } from "../formIssues";
import { useEntryFormSave } from "../useEntryFormSave";
import { addableMedications, doseField, DOSE_IDS_FIELD } from "./passSheet";

/** One dose as the sheet shows it. */
export type PassLogDose = {
  id: string;
  occurredAt: string;
  medication: NamedMedication;
  details: DoseDetails;
};

/**
 * The pass sheet's form: each dose's status, amount, time and note, saved
 * together (`intent=save`), and "Add a medication" (a given dose in the same
 * round, `intent=add`, at once). New doses (added here or on another device)
 * appear as they arrive; edits already typed in the others stay.
 */
export function PassLogForm({
  doses,
  choices,
  filesOf,
  onDone,
  onCancel,
}: {
  doses: PassLogDose[];
  /** A dose's files: how many (0 for none), and the list they open in. */
  filesOf: (doseId: string) => { count: number; to: string };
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
  // Each try's refusal is a new alert, even in the same words, so it's announced and the sheet's guard sees it.
  const [sideTry, setSideTry] = useState(0);
  const addable = addableMedications(choices, doses);
  // Among them all: one of the same name may be in the round above.
  const names = choiceNames(choices, words);
  const [adding, setAdding] = useState("");
  const toAdd = addable.find((c) => c.id === adding) ?? addable[0];
  const sideError = (adder.state === "idle" && adder.data && !adder.data.ok && adder.data.error) || null;

  return (
    <div className="space-y-4">
      <Form
        method="post"
        ref={formRef}
        className="space-y-3"
        noValidate
        onSubmit={submitOnce((event) => {
          if (unfinishedDay(event.currentTarget)) event.preventDefault();
        })}
        data-pass-log-form
      >
        <input type="hidden" name="intent" value="save" />
        {doses.map((dose) => (
          <DoseFields key={dose.id} dose={dose} files={filesOf(dose.id)} issueFor={issueFor} />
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
          className="border-base-300 flex items-end gap-2 border-t pt-4"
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
                    {names.get(c.id)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {/* The field's own padding, so the two sit level. */}
          <Button type="submit" variant="outlined" className="mb-1" disabled={adder.state !== "idle"}>
            {t("pass.add")}
          </Button>
        </adder.Form>
      )}

      {sideError && (
        <Message key={sideTry} tone="error">
          {sideError}
        </Message>
      )}
    </div>
  );
}

/**
 * One dose's fields under its medication's name and the way to its files (leaving typed changes asks first). The note folds to "Add note"
 * until it has text or a refusal, or is asked for; folded, it isn't posted.
 */
function DoseFields({
  dose,
  files,
  issueFor,
}: {
  dose: PassLogDose;
  files: { count: number; to: string };
  issueFor: (path: string) => string | undefined;
}) {
  const t = useText(timelineForms);
  const words = useWords();
  const headingId = useId();
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const noteError = issueFor(`${dose.id}.details.note`);
  const filled = !!(dose.details.note || noteError);
  const [open, setOpen] = useState(filled);
  // Opened for good (a note cleared elsewhere keeps the box). Adjusted during render, not in an effect.
  if (filled && !open) setOpen(true);
  // Only a press moves focus to the box, not a note that arrives.
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (asked) noteRef.current?.focus();
  }, [asked]);

  return (
    <fieldset
      className="border-base-300 min-w-0 space-y-1 not-first-of-type:border-t not-first-of-type:pt-3"
      aria-labelledby={headingId}
      data-pass-dose={dose.id}
      data-sheet-arrives=""
    >
      <MedicationNameLine as="h3" id={headingId} medication={dose.medication} />
      <FilesMark {...files} describedBy={headingId} />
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
      {open ? (
        <Field label={t("fields.notes")} kind="textarea" error={noteError}>
          {(control) => (
            <textarea
              {...control}
              ref={noteRef}
              name={doseField("note", dose.id)}
              rows={2}
              maxLength={MEDICATION_LIMITS.doseNote}
              defaultValue={dose.details.note ?? ""}
            />
          )}
        </Field>
      ) : (
        <Button
          variant="ghost"
          icon={Plus}
          onClick={() => {
            setOpen(true);
            setAsked(true);
          }}
          data-pass-add-note=""
        >
          {t("pass.addNote")}
        </Button>
      )}
    </fieldset>
  );
}

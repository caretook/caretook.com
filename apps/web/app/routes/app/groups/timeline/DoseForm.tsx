import type { DoseDetails, DoseStatus, PlannedDose } from "@caretook/data/schema";
import type { FormEvent, KeyboardEvent, MouseEvent } from "react";
import type { DoseDraft } from "~/lib/assistant/quickEntryDraft";
import type { TimelineEntry } from "~/lib/core/rpc";
import type { MedicationNameRow } from "~/lib/medications/medications.sync";
import type { DoseOption } from "./doseFormData";

import { useEffect, useState } from "react";
import { common, timelineForms } from "@caretook/data/i18n";
import { isDoseDetails, MEDICATION_LIMITS } from "@caretook/data/schema";
import { MedicationNameLine, type NamedMedication } from "~/components/medications";
import { HeldTags } from "~/components/tags";
import { ChoiceGroup, Field, FormFooter, Message, MoreFields, Notice, unfinishedDay } from "~/components/ui";
import { DateTimeField } from "~/components/ui/date";
import { formString } from "~/lib/core/form";
import { onDemo } from "~/lib/marketing/noindex";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { asNeededPassOf, doseStatusOptions, NEW_MEDICATION_OPTION, parseDoseOption } from "./doseFormData";
import { doseChoiceOptions } from "./doseOptionIcon";
import { parseOccurredAt } from "./entryFormData";
import { issueForIn } from "./formIssues";
import { NewEntryFiles } from "./NewEntryFiles";
import { QuickAddFields } from "./QuickAddFields";
import { useEntryFormSave } from "./useEntryFormSave";

type Props = {
  onDone?: () => void;
  onCancel?: () => void;
} & (
  | {
      /** Logging a new dose: the slots due now, every current medication, then "+ New medication" (`doseSheetOptions`). */
      options: DoseOption[];
      /** Names the group has used, suggested under the quick add's name. */
      names?: readonly MedicationNameRow[];
      /**
       * Easy mode: large buttons with none picked unless `initialOption` says, and the amount, when and
       * note under "More". Saving with none picked asks for one.
       */
      easy?: boolean;
      /** The option to start on; the first when left out (none in easy mode). */
      initialOption?: string | null;
      /** Why a dose about to be logged may be a mistake ("already given"), asked before saving. */
      warningsFor?: (planned: PlannedDose) => string[];
      /** What to fill it in with (quick entry's Edit). */
      draft?: DoseDraft | null;
      /** When it starts at (an ISO time, a past day's +), unless the draft has a time; now when left out. */
      initialAt?: string | null;
      entry?: never;
      medication?: never;
    }
  | {
      /** Editing this dose: its medication is fixed. */
      entry: TimelineEntry;
      medication: NamedMedication;
      options?: never;
      easy?: never;
      names?: never;
      initialOption?: never;
      warningsFor?: never;
      draft?: never;
      initialAt?: never;
    }
);

/**
 * Log or edit a dose: the medication (a choice when logging), whether it was
 * given, skipped or refused, the amount (the medication's dose to start
 * with; none for an as-needed Med time, whose medications each give their
 * own), when (now to start with) and a note. Logging, the last choice
 * ("+ New medication") asks for a medication's name, dose and type instead,
 * and saving adds it with the dose. Logging takes tags (`HeldTags`): the
 * dose's, or every dose's of a Med time, never the new medication's. Logging one dose takes files
 * (`NewEntryFiles`; not on the demo), which the action stores on it once it has saved. Posts to the sheet route's clientAction,
 * which writes it locally (`logDose`, `logDoseOfNewMedication`, `updateDose`).
 */
export function DoseForm(props: Props) {
  const { entry, onDone, onCancel } = props;
  const t = useText(timelineForms);
  const kit = useText(common);
  const words = useWords();
  const { Form, submitOnce, formRef, resetKey, busy, result, issues } = useEntryFormSave({
    adding: !entry,
    onDone,
  });
  const issueFor = (...paths: string[]) => issueForIn(words, issues, ...paths);
  const stored: DoseDetails | undefined = isDoseDetails(entry?.details) ? entry.details : undefined;
  const options = props.options ?? [];
  const easy = props.easy ?? false;
  const size = easy ? "lg" : "md";
  const [choice, setChoice] = useState<string | null>(() => {
    const start = options.find((o) => o.value === props.initialOption)?.value;
    // "+ New medication" alone is no choice to make: it's the form.
    const first = easy && options[0]?.value !== NEW_MEDICATION_OPTION ? null : options[0]?.value;
    return start ?? first ?? null;
  });
  // A choice can go while the sheet is open (another device gave it): then none is picked.
  const chosen = options.find((o) => o.value === choice);
  // Counts the saves pressed with none picked, so each moves focus to the choices.
  const [missed, setMissed] = useState(0);
  useEffect(() => {
    if (missed) formRef.current?.querySelector<HTMLElement>('[role="radiogroup"][aria-invalid]')?.focus();
  }, [missed, formRef]);
  const picked = parseDoseOption(choice ?? "");
  const medicationId = entry ? (stored?.medicationId ?? "") : picked.medicationId;
  // "+ New medication": its dose is the one typed for it.
  const adding = !entry && choice === NEW_MEDICATION_OPTION;
  // An as-needed Med time gives each of its medications its own amount: no Amount to type.
  const round = !entry && !!asNeededPassOf(choice ?? "");
  const [newDose, setNewDose] = useState("");
  const doseOf = (value: string | null) =>
    value === NEW_MEDICATION_OPTION ? newDose : (options.find((o) => o.value === value)?.dose ?? "");
  // A slot in a pass logs the pass too, so the dose still answers it after the pass moves.
  const passId = chosen?.passId ?? null;
  // An interval slot posts its moment, so its dose keys by it however late it's logged.
  const slotAt = chosen?.slotAt ?? null;
  const draft = props.draft ?? null;
  const [status, setStatus] = useState<DoseStatus>(stored?.status ?? draft?.status ?? "given");
  // The amount follows the chosen medication's dose until it's typed in (or came filled in).
  const [amount, setAmount] = useState({
    value: stored ? (stored.amount ?? "") : (draft?.amount ?? doseOf(choice)),
    // An empty draft amount is quick entry asking: the usual dose must not fill it in.
    typed: !!entry || (draft?.amount ?? null) !== null,
  });
  // Warnings shown for this choice; a new press with the same ones saves.
  const [warnings, setWarnings] = useState<string[]>([]);
  const choose = (value: string) => {
    setChoice(value);
    setMissed(0);
    setWarnings([]);
    // Leaving "+ New medication" unmounts its fields, which start empty on return like the other
    // drafts here (each choice's own), so its typed dose goes with them.
    const leaving = choice === NEW_MEDICATION_OPTION && value !== NEW_MEDICATION_OPTION;
    if (leaving) setNewDose("");
    if (!amount.typed) setAmount({ value: doseOf(value), typed: false });
  };
  const typeNewDose = (value: string) => {
    setNewDose(value);
    if (!amount.typed) setAmount({ value, typed: false });
  };
  const chooseStatus = (value: DoseStatus) => {
    setStatus(value);
    setWarnings([]);
  };
  const checkWarnings = (event: FormEvent<HTMLFormElement>) => {
    if (easy && !chosen) {
      event.preventDefault();
      setMissed((n) => n + 1);
      return;
    }
    if (unfinishedDay(event.currentTarget)) return event.preventDefault();
    // A new medication has no doses to warn about.
    if (!props.warningsFor || adding) return;
    const occurredAt = parseOccurredAt(formString(new FormData(event.currentTarget), "occurredAt"));
    const found = props.warningsFor({
      medicationId,
      status,
      scheduledFor: picked.slot,
      passId,
      occurredAt: occurredAt || null,
    });
    if (found.length && found.join("\n") !== warnings.join("\n")) {
      event.preventDefault();
      setWarnings(found);
    }
  };

  // "Log anyway" is a press of its own: the rest of the double click (a click's `detail` counts
  // its presses) or of the held Enter that showed the warnings doesn't save, as nobody has read them.
  const ignoreRestOfDoubleClick = (event: MouseEvent<HTMLFormElement>) => {
    if (!warnings.length || event.detail < 2) return;
    if ((event.target as Element).closest('button[type="submit"]')) event.preventDefault();
  };
  const ignoreHeldEnter = (event: KeyboardEvent<HTMLFormElement>) => {
    if (!warnings.length || !event.repeat || event.key !== "Enter") return;
    // In the note, a held Enter is new lines.
    if (!(event.target instanceof HTMLTextAreaElement)) event.preventDefault();
  };

  const refusedDetails = !!issueFor("details.amount", "occurredAt", "details.note");
  const details = (
    <>
      {!round && (
        <Field label={t("fields.amount")} kind="input" error={issueFor("details.amount")}>
          {(control) => (
            <input
              {...control}
              name="amount"
              maxLength={MEDICATION_LIMITS.doseAmount}
              value={amount.value}
              onChange={(e) => setAmount({ value: e.target.value, typed: true })}
            />
          )}
        </Field>
      )}

      <DateTimeField
        name="occurredAt"
        label={t("fields.when")}
        required
        defaultValue={entry?.occurredAt ?? draft?.occurredAt ?? props.initialAt ?? undefined}
        error={issueFor("occurredAt")}
      />

      <Field label={t("fields.notes")} kind="textarea" error={issueFor("details.note")}>
        {(control) => (
          <textarea
            {...control}
            name="note"
            rows={2}
            maxLength={MEDICATION_LIMITS.doseNote}
            defaultValue={stored?.note ?? draft?.note ?? ""}
          />
        )}
      </Field>
    </>
  );

  return (
    <Form
      method="post"
      ref={formRef}
      className="space-y-1"
      noValidate
      onSubmit={submitOnce(checkWarnings)}
      onClick={ignoreRestOfDoubleClick}
      onKeyDown={ignoreHeldEnter}
    >
      {entry ? (
        <MedicationNameLine medication={props.medication} data-dose-medication="" />
      ) : (
        <>
          {options.length === 1 && adding ? (
            // No medications yet: the quick add is the only choice.
            <input type="hidden" name="medicationId" value={NEW_MEDICATION_OPTION} />
          ) : (
            <ChoiceGroup
              name="medicationId"
              label={t("fields.medication")}
              required
              options={doseChoiceOptions(options, easy)}
              value={choice}
              onChange={choose}
              error={missed ? t("dose.pickOne") : issueFor("details.medicationId")}
              layout="list"
              size={size}
            />
          )}
          {passId && <input type="hidden" name="passId" value={passId} />}
          {slotAt && <input type="hidden" name="slotAt" value={slotAt} />}
          {adding && <QuickAddFields names={props.names ?? []} issues={issues} onDoseChange={typeNewDose} />}
        </>
      )}

      <ChoiceGroup
        name="status"
        label={t("fields.status")}
        required
        options={doseStatusOptions(words)}
        value={status}
        onChange={chooseStatus}
        error={issueFor("details.status")}
        size={size}
      />

      {easy ? (
        <MoreFields
          size="lg"
          label={t("dose.more")}
          startOpen={!!(draft || props.initialAt)}
          refusal={refusedDetails ? result : undefined}
        >
          {details}
        </MoreFields>
      ) : (
        details
      )}

      {!entry && !round && !onDemo() && <NewEntryFiles key={`files-${resetKey}`} busy={busy} />}
      {!entry && <HeldTags key={resetKey} target="entry" />}

      {warnings.length > 0 && (
        <Notice tone="warning" role="alert" data-dose-warning="">
          {t("dose.warning", { warnings: warnings.join(" ") })}
        </Notice>
      )}

      {result && !result.ok && !issues.length && <Message tone="error">{result.error}</Message>}

      <FormFooter
        submitLabel={
          entry ? t("actions.saveChanges") : warnings.length ? t("actions.logAnyway") : t("actions.logDose")
        }
        size={size}
        busy={busy}
        busyLabel={kit("actions.saving")}
        cancel={onCancel && { label: kit("kit.cancel"), onCancel }}
      />
    </Form>
  );
}

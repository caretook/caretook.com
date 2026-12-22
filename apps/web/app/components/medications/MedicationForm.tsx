import type { MedicationType, NewMedicationDraft } from "@caretook/data/schema";
import type { ActionResult, CreateResult, FieldIssue } from "~/lib/core/api";
import type { LocalPass } from "~/lib/medications/medicationPasses.sync";
import type { IntervalAnchors } from "~/lib/medications/medicationFormData";
import type { LocalMedication, MedicationNameRow } from "~/lib/medications/medications.sync";
import type { MedicationSheetPart } from "~/lib/medications/medicationSheets";
import type { LocalCondition } from "~/lib/profiles/conditions.sync";
import type { LocalProvider } from "~/lib/providers/providers.sync";

import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";
import { labelWords, medications } from "@caretook/data/i18n";
import { medicationForm } from "@caretook/data/labels/medications";
import { medicationType } from "@caretook/data/labels/medicationTypes";
import { MEDICATION_FORMS, MEDICATION_LIMITS } from "@caretook/data/schema";
import { NameField } from "~/components/medications";
import {
  ChoiceGroup,
  Field,
  FormFooter,
  FormTabs,
  Message,
  revealField,
  unfinishedDay,
} from "~/components/ui";
import { HeldTags } from "~/components/tags";
import { DayField } from "~/components/ui/date";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { CONDITION_IDS_PATH } from "~/lib/profiles/medicationConditions.sync";
import { ConditionsField } from "./ConditionsField";
import { useSaveOnce } from "~/lib/core/useSaveOnce";
import { FIELD, isFieldIssue, issueFor } from "~/lib/medications/medicationFormData";
import { ProviderPickerField } from "./ProviderPickerField";
import { ScheduleFields } from "./ScheduleFields";
import { MEDICATION_TYPES } from "@caretook/data/domain";

/** A one-line text field, posting `name`. */
function TextField({
  label,
  name,
  defaultValue,
  max,
  issues,
  placeholder,
  onChange,
}: {
  label: string;
  name: (typeof FIELD)[keyof typeof FIELD];
  defaultValue: string | null | undefined;
  max: number;
  issues: FieldIssue[];
  placeholder?: string;
  onChange?: (value: string) => void;
}) {
  return (
    <Field label={label} error={issueFor(issues, name)} kind="input">
      {(control) => (
        <input
          {...control}
          name={name}
          maxLength={max}
          defaultValue={defaultValue ?? ""}
          placeholder={placeholder}
          autoComplete="off"
          onChange={onChange && ((e) => onChange(e.target.value))}
        />
      )}
    </Field>
  );
}

/** The issue paths shown on the Details and Refills tabs (the rest are on Essentials). */
const DETAILS_PATHS: readonly string[] = [FIELD.form, FIELD.directions, FIELD.reason, FIELD.startedOn];
const REFILLS_PATHS: readonly string[] = [
  FIELD.refillsLeft,
  FIELD.rxNumber,
  FIELD.lastFilledOn,
  FIELD.quantity,
];

/**
 * Add or edit a medication. Posts to its route's clientAction, which
 * writes on the device (with its change entry, and any prescriber or
 * pharmacy added here); the shared Zod schema's messages show on the fields.
 * The status (completed, discontinued) isn't edited here: the status actions
 * do that.
 */
export function MedicationForm({
  medication,
  providers,
  passes,
  names,
  conditions = [],
  conditionIds = [],
  zoneNote,
  intervalAnchors = null,
  draft,
  today,
  essentials = false,
  startAt = null,
  onDone,
  onCancel,
}: {
  /** Editing this medication; omit to add one. */
  medication?: LocalMedication;
  /** Adding: what the fields start with (quick entry's "new med lisinopril 10 mg tablet"). */
  draft?: Pick<NewMedicationDraft, "name" | "strength" | "form" | "directions"> | null;
  /** Adding: the recipient's today ("YYYY-MM-DD"), what Started on starts with. */
  today?: string;
  providers: readonly LocalProvider[];
  /** The group's passes, deleted ones too (`useSchedulePasses`). */
  passes: readonly LocalPass[];
  names: readonly MedicationNameRow[];
  /** The recipient's live conditions, for the For field. */
  conditions?: readonly LocalCondition[];
  /** What the medication is for as the form opens. */
  conditionIds?: readonly string[];
  zoneNote: string | null;
  /** Editing: what Every few hours' Next dose at starts from (its loader's `loadIntervalAnchors`). */
  intervalAnchors?: IntervalAnchors | null;
  /** Only the first screen, through For: no tabs, so no Details or Refills (the setup pages). */
  essentials?: boolean;
  /** Where it opens: on the Refills tab, or at the Prescriber picker, focused. Null: at its start. */
  startAt?: MedicationSheetPart | null;
  /** After a save; adding one passes the new medication's id. The form itself never navigates. */
  onDone: (id?: string) => void;
  /** Without it there's no Cancel (the setup pages' form stays on its page). */
  onCancel?: () => void;
}) {
  const t = useText(medications);
  const words = useWords();
  const fetcher = useFetcher<ActionResult | CreateResult>();
  const { submitOnce } = useSaveOnce(fetcher.state, fetcher.data);
  const formRef = useRef<HTMLFormElement>(null);
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const issues = result && !result.ok ? result.issues : [];
  const busy = fetcher.state !== "idle";
  // The usual dose as typed: the schedule's amounts show it as their placeholder.
  const [dose, setDose] = useState(medication?.dose ?? "");
  // A new medication starts on Prescription; an old one with no type starts on none (required on save).
  const [type, setType] = useState<MedicationType | null>(medication ? medication.type : "prescription");

  // A save goes to `onDone`; a refusal moves focus to the first field it's about.
  const handled = useRef<ActionResult | CreateResult | undefined>(undefined);
  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data || handled.current === fetcher.data) return;
    handled.current = fetcher.data;
    if (fetcher.data.ok) {
      onDone("id" in fetcher.data ? fetcher.data.id : undefined);
      return;
    }
    const form = formRef.current;
    // The first field marked invalid, else a picker with an error. In the Times list that's the first
    // med time, or the first added time when the message is about the times themselves.
    const invalid = form?.querySelector<HTMLElement>('[aria-invalid="true"]');
    const addedTime =
      !issueFor(fetcher.data.issues, "schedule.passes") && issueFor(fetcher.data.issues, "schedule.times")
        ? invalid?.querySelector("[data-time-slot]")
        : null;
    const target =
      invalid instanceof HTMLFieldSetElement
        ? (addedTime ?? invalid).querySelector<HTMLElement>('input:not([type="hidden"]), select, button')
        : (invalid ??
          form?.querySelector<HTMLElement>(
            '[data-provider-picker]:has([data-picker-error]) input:not([type="hidden"]), [data-conditions-picker]:has([data-picker-error]) input:not([type="hidden"])',
          ));
    // On another tab, its tab opens first: on the next frame, outside this effect, where FormTabs'
    // flushSync renders the switch before the focus (ProviderForm does the same).
    if (target) requestAnimationFrame(() => revealField(form, target));
  }, [fetcher.state, fetcher.data, onDone]);

  // On the next frame, once the sheet has taken focus itself: a field with focus inside it keeps it.
  useEffect(() => {
    if (startAt !== "providers") return;
    const frame = requestAnimationFrame(() => {
      const picker = formRef.current?.querySelector('[data-provider-picker="prescriber"]');
      revealField(formRef.current, picker?.querySelector('input:not([type="hidden"]), button') ?? undefined);
      picker?.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(frame);
  }, [startAt]);

  const unshown = issues.filter((i) => !isFieldIssue(i.path));
  const general =
    result && !result.ok && (issues.length === 0 || unshown.length > 0)
      ? (unshown[0]?.message ?? result.error)
      : undefined;
  const hasIssue = (paths: readonly string[]) => issues.some((i) => paths.includes(i.path));

  // Saved values (or quick entry's draft) on a tab mark it, so editing never hides them.
  const detailsSaved =
    !!(medication?.form ?? draft?.form) ||
    !!(medication?.directions ?? draft?.directions) ||
    !!medication?.reason;
  const refillsSaved =
    !!medication &&
    (medication.refillsLeft !== null ||
      !!medication.rxNumber ||
      !!medication.lastFilledOn ||
      !!medication.quantity);

  const essentialFields = (
    <div className="space-y-1">
      <NameField
        defaultValue={medication?.name ?? draft?.name ?? ""}
        names={names}
        error={issueFor(issues, "name")}
      />

      <ChoiceGroup
        name={FIELD.type}
        label={t("form.type")}
        options={MEDICATION_TYPES.map((value) => ({
          value,
          label: labelWords({ medicationType }, value, words),
        }))}
        value={type}
        onChange={setType}
        error={issueFor(issues, "type")}
        required
      />

      {/* Side by side on phones too. */}
      <div className="grid grid-cols-2 gap-x-3" data-strength-dose>
        <TextField
          label={t("form.strength")}
          name={FIELD.strength}
          defaultValue={medication?.strength ?? draft?.strength}
          max={MEDICATION_LIMITS.strength}
          issues={issues}
          placeholder={t("form.strengthHint")}
        />
        <TextField
          label={t("form.dose")}
          name={FIELD.dose}
          defaultValue={medication?.dose}
          max={MEDICATION_LIMITS.dose}
          issues={issues}
          placeholder={t("form.doseHint")}
          onChange={setDose}
        />
      </div>

      <ScheduleFields
        initial={medication?.schedule ?? null}
        passes={passes}
        dose={dose}
        issues={issues}
        zoneNote={zoneNote}
        intervalAnchors={intervalAnchors}
      />

      <ProviderPickerField
        kind="prescriber"
        providers={providers}
        initialId={medication?.prescriberId ?? null}
        error={issueFor(issues, "prescriberId")}
      />
      <ProviderPickerField
        kind="pharmacy"
        providers={providers}
        initialId={medication?.pharmacyId ?? null}
        error={issueFor(issues, "pharmacyId")}
      />
      <ConditionsField
        conditions={conditions}
        initialIds={conditionIds}
        error={issueFor(issues, CONDITION_IDS_PATH)}
      />
    </div>
  );

  const details = (
    <div className="space-y-1">
      <Field label={t("form.form")} error={issueFor(issues, "form")} kind="select">
        {(control) => (
          <select {...control} name={FIELD.form} defaultValue={medication?.form ?? draft?.form ?? ""}>
            <option value="">{t("form.formNone")}</option>
            {MEDICATION_FORMS.map((form) => (
              <option key={form} value={form}>
                {labelWords({ medicationForm }, form, words)}
              </option>
            ))}
          </select>
        )}
      </Field>

      <Field label={t("form.directions")} error={issueFor(issues, "directions")} kind="textarea">
        {(control) => (
          <textarea
            {...control}
            name={FIELD.directions}
            rows={2}
            maxLength={MEDICATION_LIMITS.directions}
            defaultValue={medication?.directions ?? draft?.directions ?? ""}
            placeholder={t("form.directionsHint")}
          />
        )}
      </Field>

      <TextField
        label={t("form.reason")}
        name={FIELD.reason}
        defaultValue={medication?.reason}
        max={MEDICATION_LIMITS.reason}
        issues={issues}
        placeholder={t("form.reasonHint")}
      />

      {/* Dates its "started" entry on the timeline; editing it later moves the entry. */}
      <DayField
        label={t("form.startedOn")}
        name={FIELD.startedOn}
        defaultValue={medication ? medication.startedOn : today}
        error={issueFor(issues, FIELD.startedOn)}
      />
    </div>
  );

  const refills = (
    <div className="space-y-1">
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Field label={t("form.refillsLeft")} error={issueFor(issues, "refillsLeft")} kind="input">
          {(control) => (
            <input
              {...control}
              type="number"
              inputMode="numeric"
              className={`${control.className ?? ""} no-stepper`}
              name={FIELD.refillsLeft}
              min={0}
              max={MEDICATION_LIMITS.refillsMax}
              step={1}
              defaultValue={medication?.refillsLeft ?? ""}
            />
          )}
        </Field>
        <TextField
          label={t("form.rxNumber")}
          name={FIELD.rxNumber}
          defaultValue={medication?.rxNumber}
          max={MEDICATION_LIMITS.rxNumber}
          issues={issues}
        />
      </div>
      <div className="grid gap-x-3 sm:grid-cols-2">
        <DayField
          label={t("form.lastFilled")}
          name={FIELD.lastFilledOn}
          defaultValue={medication?.lastFilledOn}
          error={issueFor(issues, FIELD.lastFilledOn)}
        />
        <TextField
          label={t("form.quantity")}
          name={FIELD.quantity}
          defaultValue={medication?.quantity}
          max={MEDICATION_LIMITS.quantity}
          issues={issues}
          placeholder={t("form.quantityHint")}
        />
      </div>
    </div>
  );

  return (
    <fetcher.Form
      method="post"
      ref={formRef}
      className="space-y-1"
      noValidate
      onSubmit={submitOnce((e) => {
        if (unfinishedDay(e.currentTarget)) e.preventDefault();
      })}
      data-medication-form
    >
      <input type="hidden" name="intent" value={medication ? "update" : "create"} />

      {/* Every panel stays mounted: hidden tabs keep their values, submit them and count for Discard. */}
      {essentials ? (
        essentialFields
      ) : (
        <FormTabs
          label={t("form.sections")}
          defaultTab={startAt === "refills" ? "refills" : undefined}
          tabs={[
            { id: "essentials", label: t("form.essentials"), panel: essentialFields },
            {
              id: "details",
              label: t("form.details"),
              panel: details,
              hasContent: detailsSaved,
              error: hasIssue(DETAILS_PATHS),
            },
            {
              id: "refills",
              label: t("form.refills"),
              panel: refills,
              hasContent: refillsSaved,
              error: hasIssue(REFILLS_PATHS),
            },
          ]}
        />
      )}

      {!medication && <HeldTags target="medication" />}

      {general && (
        <Message tone="error" data-form-error="">
          {general}
        </Message>
      )}

      <FormFooter
        submitLabel={medication ? t("form.save") : t("form.add")}
        busy={busy}
        cancel={onCancel ? { label: t("form.cancel"), onCancel } : undefined}
      />
    </fetcher.Form>
  );
}

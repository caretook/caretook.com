import type { ActionResult, FieldIssue } from "~/lib/core/api";
import type { LocalCondition } from "~/lib/profiles/conditions.sync";
import type { LocalProvider } from "~/lib/providers/providers.sync";

import { common, setup } from "@caretook/data/i18n";
import { CONDITION_LIMITS, type ConditionStatus } from "@caretook/data/schema";
import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";
import { ProviderPickerField, ProvidersPickerField } from "~/components/providers";
import { ChoiceGroup, Field, FormFooter, Message } from "~/components/ui";
import { useSaveOnce } from "~/lib/core/useSaveOnce";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { monthNames } from "~/lib/profiles/conditions";
import { fitsCondition } from "~/lib/providers/providerPicker";
import { CONDITION_FIELD } from "~/lib/profiles/conditionActions";
import { ConditionNameField } from "./ConditionNameField";

const issueFor = (issues: FieldIssue[], path: string) => issues.find((i) => i.path === path)?.message;

/**
 * Add a condition, or edit one: its name (with suggestions), roughly since
 * when (a year, and a month with it) and a short note.
 * A new one also says whether it's active or past; a past one also roughly
 * when it ended. Who diagnosed it (one
 * provider) and who manages it (any number) are picked from the group's
 * providers, or added by name with the save. A save calls `onDone`; a
 * refusal shows on its field, which takes focus. The write is local, so it
 * works offline.
 */
export function ConditionForm({
  condition,
  groupNames,
  providers,
  managerIds = [],
  onDone,
  onCancel,
}: {
  /** Editing this condition; omit to add one. */
  condition?: LocalCondition;
  groupNames: readonly string[];
  /** The group's providers, deleted ones too (`useFormProviders`). */
  providers: readonly LocalProvider[];
  /** Who manages it as the form opens. */
  managerIds?: readonly string[];
  onDone: () => void;
  onCancel: () => void;
}) {
  const t = useText(setup);
  const kit = useText(common);
  const statusOptions: { value: ConditionStatus; label: string }[] = [
    { value: "active", label: t("conditions.form.active") },
    { value: "resolved", label: t("conditions.form.resolved") },
  ];
  const fetcher = useFetcher<ActionResult>();
  const { submitOnce } = useSaveOnce(fetcher.state, fetcher.data);
  const formRef = useRef<HTMLFormElement>(null);
  const busy = fetcher.state !== "idle";
  const result = busy ? undefined : fetcher.data;
  const issues = result && !result.ok ? result.issues : [];

  // A new one's choice; an existing one's status changes from its view. Only a past one has an end.
  const [status, setStatus] = useState<ConditionStatus>("active");
  const past = (condition?.status ?? status) === "resolved";

  const handled = useRef<ActionResult | undefined>(undefined);
  useEffect(() => {
    if (!result || handled.current === result) return;
    handled.current = result;
    if (result.ok) onDone();
    else {
      const form = formRef.current;
      // The name, else the first field marked invalid, else a picker with an error.
      const target = issueFor(result.issues, "name")
        ? form?.querySelector<HTMLElement>("[data-condition-name-field] input")
        : (form?.querySelector<HTMLElement>('[aria-invalid="true"]') ??
          form?.querySelector<HTMLElement>(
            ':is([data-provider-picker], [data-providers-picker]):has([data-picker-error]) :is(input:not([type="hidden"]), button)',
          ));
      target?.focus();
    }
  }, [result, onDone]);

  const nameError = issueFor(issues, "name");
  const yearError = issueFor(issues, "sinceYear");
  const monthError = issueFor(issues, "sinceMonth");
  const endYearError = issueFor(issues, "endYear");
  const endMonthError = issueFor(issues, "endMonth");
  const noteError = issueFor(issues, "note");
  const diagnosedError = issueFor(issues, "diagnosedById");
  const managedError = issueFor(issues, "managedBy");
  const general =
    result &&
    !result.ok &&
    ![
      nameError,
      yearError,
      monthError,
      endYearError,
      endMonthError,
      noteError,
      diagnosedError,
      managedError,
    ].some(Boolean)
      ? result.error
      : undefined;

  return (
    <fetcher.Form
      method="post"
      ref={formRef}
      className="space-y-1"
      noValidate
      onSubmit={submitOnce()}
      data-condition-form={condition ? "edit" : "add"}
    >
      <input type="hidden" name={CONDITION_FIELD.intent} value={condition ? "update" : "create"} />
      {condition && <input type="hidden" name={CONDITION_FIELD.conditionId} value={condition.id} />}
      <ConditionNameField initial={condition?.name ?? ""} groupNames={groupNames} error={nameError} />
      <YearMonthFields
        yearName={CONDITION_FIELD.sinceYear}
        monthName={CONDITION_FIELD.sinceMonth}
        yearLabel={t("conditions.form.sinceYear")}
        monthLabel={t("conditions.form.sinceMonth")}
        year={condition?.sinceYear}
        month={condition?.sinceMonth}
        yearError={yearError}
        monthError={monthError}
      />
      {past && (
        <YearMonthFields
          yearName={CONDITION_FIELD.endYear}
          monthName={CONDITION_FIELD.endMonth}
          yearLabel={t("conditions.form.endYear")}
          monthLabel={t("conditions.form.month")}
          year={condition?.endYear}
          month={condition?.endMonth}
          yearError={endYearError}
          monthError={endMonthError}
        />
      )}
      <Field kind="input" label={t("conditions.form.note")} error={noteError}>
        {(control) => (
          <input
            {...control}
            name={CONDITION_FIELD.note}
            defaultValue={condition?.note ?? ""}
            maxLength={CONDITION_LIMITS.note}
            placeholder={t("conditions.form.noteExample")}
            autoComplete="off"
          />
        )}
      </Field>
      <ProviderPickerField
        pickerId="diagnosedBy"
        name={CONDITION_FIELD.diagnosedById}
        newName={CONDITION_FIELD.newDiagnosedBy}
        legend={t("conditions.form.diagnosedBy")}
        chipsLabel={t("conditions.form.diagnosedBy")}
        noun="provider"
        placeholder={t("conditions.form.searchProviders")}
        emptyText={t("conditions.form.noProviders")}
        fits={fitsCondition}
        providers={providers}
        initialId={condition?.diagnosedById ?? null}
        error={diagnosedError}
      />
      <input type="hidden" name={CONDITION_FIELD.managers} value="1" />
      <ProvidersPickerField
        pickerId="managedBy"
        name={CONDITION_FIELD.managerId}
        newName={CONDITION_FIELD.newManager}
        legend={t("conditions.form.managedBy")}
        chipsLabel={t("conditions.form.managersChips")}
        comboLabel={t("conditions.form.addManager")}
        noun="provider"
        placeholder={t("conditions.form.searchProviders")}
        emptyText={t("conditions.form.noOtherProviders")}
        fits={fitsCondition}
        providers={providers}
        initialIds={managerIds}
        error={managedError}
      />
      {!condition && (
        <ChoiceGroup
          label={t("conditions.form.status")}
          name={CONDITION_FIELD.status}
          options={statusOptions}
          value={status}
          onChange={setStatus}
          className="pt-1"
        />
      )}
      {general && <Message tone="error">{general}</Message>}
      <FormFooter
        submitLabel={condition ? kit("actions.save") : t("conditions.form.submit")}
        busy={busy}
        cancel={{ label: kit("kit.cancel"), onCancel }}
      />
    </fetcher.Form>
  );
}

/** Roughly when: a year, and a month with it. A month needs a year, so the year is marked required while one is chosen. */
function YearMonthFields({
  yearName,
  monthName,
  yearLabel,
  monthLabel,
  year,
  month,
  yearError,
  monthError,
}: {
  yearName: string;
  monthName: string;
  yearLabel: string;
  monthLabel: string;
  year: number | null | undefined;
  month: number | null | undefined;
  yearError: string | undefined;
  monthError: string | undefined;
}) {
  const t = useText(setup);
  const words = useWords();
  const [chosen, setChosen] = useState(String(month ?? ""));
  return (
    <div className="grid grid-cols-2 gap-3">
      <Field kind="input" label={yearLabel} error={yearError} required={chosen !== ""}>
        {(control) => (
          <input
            {...control}
            name={yearName}
            defaultValue={year ?? ""}
            inputMode="numeric"
            maxLength={4}
            placeholder={t("conditions.form.yearExample")}
            autoComplete="off"
          />
        )}
      </Field>
      <Field kind="select" label={monthLabel} error={monthError}>
        {(control) => (
          <select {...control} name={monthName} value={chosen} onChange={(e) => setChosen(e.target.value)}>
            <option value="">{t("conditions.form.noMonth")}</option>
            {monthNames(words).map((name, i) => (
              <option key={name} value={i + 1}>
                {name}
              </option>
            ))}
          </select>
        )}
      </Field>
    </div>
  );
}

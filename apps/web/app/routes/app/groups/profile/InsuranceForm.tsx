import type { InsurancePlan, InsuranceRank } from "@caretook/data/schema";
import type { PlanField } from "./detailsFormData";

import { labelWords, profilePages } from "@caretook/data/i18n";
import { insuranceRank } from "@caretook/data/labels/profiles";
import { DETAILS_LIMITS, INSURANCE_RANKS, PROVIDER_LIMITS } from "@caretook/data/schema";
import { useState } from "react";
import { ChoiceGroup, Field } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { useOnline } from "~/lib/sync/useOnline";
import { RemoveRow } from "./RemoveRow";
import { SheetButtons } from "./SheetButtons";
import { useSheetForm } from "./useSheetForm";

/**
 * One insurance plan's form: its coverage (primary, secondary or other),
 * insurer, plan name, member ID, group number and the insurer's phone. It
 * posts the plan to the sheet's action (online only); a save closes the
 * sheet, and an error shows on its field, which takes focus. Editing, Remove
 * is under Save.
 */
export function InsuranceForm({
  plan,
  rank,
  onDone,
  onCancel,
  removeIntent,
}: {
  /** The plan being edited; omit to add one. */
  plan?: InsurancePlan;
  /** The coverage it starts with. */
  rank: InsuranceRank;
  onDone: () => void;
  onCancel: () => void;
  /** Editing: the `intent` its Remove posts. */
  removeIntent?: string;
}) {
  const t = useText(profilePages);
  const words = useWords();
  const online = useOnline();
  const { Form, submit, busy, result, formRef, error } = useSheetForm<PlanField>(onDone);
  // A new plan's id, kept through a failed save, so trying again never adds it twice.
  const [id] = useState(() => plan?.id ?? crypto.randomUUID());
  const text = (
    field: Exclude<PlanField, "id" | "rank">,
    label: string,
    max: number,
    { required, tel }: { required?: boolean; tel?: boolean } = {},
  ) => (
    <Field kind="input" label={label} error={error(field)} required={required}>
      {(control) => (
        <input
          {...control}
          name={field}
          type={tel ? "tel" : "text"}
          defaultValue={plan?.[field] ?? ""}
          maxLength={max + 20}
          autoComplete="off"
        />
      )}
    </Field>
  );

  return (
    <Form method="post" noValidate className="space-y-1" ref={formRef} data-insurance-form="">
      <input type="hidden" name="id" value={id} />
      <ChoiceGroup
        label={t("insurance.coverage")}
        name="rank"
        options={INSURANCE_RANKS.map((value) => ({
          value,
          label: labelWords({ insuranceRank }, value, words),
        }))}
        defaultValue={rank}
        error={error("rank")}
        required
      />
      {text("insurer", t("insurance.insurer"), DETAILS_LIMITS.insurer, { required: true })}
      {text("planName", t("insurance.planName"), DETAILS_LIMITS.planName)}
      {text("memberId", t("insurance.memberId"), DETAILS_LIMITS.memberId, { required: true })}
      {text("groupNumber", t("insurance.groupNumber"), DETAILS_LIMITS.groupNumber)}
      {text("phone", t("insurance.phone"), PROVIDER_LIMITS.phoneNumber, { tel: true })}
      <SheetButtons busy={busy} result={result} onCancel={onCancel} />
      {removeIntent && (
        <RemoveRow
          label={t("insurance.remove")}
          disabled={busy || !online}
          onRemove={() => submit({ intent: removeIntent })}
        />
      )}
    </Form>
  );
}

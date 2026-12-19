import type { ReactNode } from "react";
import type { FieldIssue } from "~/lib/core/api";
import type { NutritionDetails, Portion, UnitChoices } from "@caretook/data/schema";

import { useState } from "react";
import { nutritionText, timelineForms } from "@caretook/data/i18n";
import { measureUnitLabel, PORTIONS, TIMELINE_LIMITS } from "@caretook/data/schema";
import { ChoiceGroup, Field } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { amountInputValue, storedAmountName } from "./entryFormData";
import { amountIssue, issueForIn } from "./formIssues";

/** What each portion's box draws; its full words (`nutritionText`) name it. */
const PORTION_SHORT: Partial<Record<Portion, string>> = { quarter: "¼", half: "½", threeQuarters: "¾" };

type Item = NutritionDetails["item"];
const ITEMS: readonly Item[] = ["food", "drink"];

/**
 * A nutrition entry's own fields, the required ones first: Food or Drink, a
 * food's portion eaten or a drink's amount, and `when`; then what it was (the
 * entry's title) and a food's estimated energy, both optional. Amounts are
 * typed in the user's `units`; entryFormData converts them back to kcal and mL.
 *
 * `stored` is the entry or draft being filled in; a new one starts as a food.
 * The form remounts these fields after each save that adds (`key`), so the
 * choices start over.
 */
export function NutritionFields({
  stored,
  storedTitle,
  units,
  issues,
  when,
}: {
  stored?: NutritionDetails;
  storedTitle?: string | null;
  units: UnitChoices;
  issues: FieldIssue[];
  /** The form's When field. */
  when: ReactNode;
}) {
  const t = useText(timelineForms);
  const said = useText(nutritionText);
  const words = useWords();
  const [item, setItem] = useState<Item>(stored?.item ?? "food");
  const food = stored?.item === "food" ? stored : undefined;
  const drink = stored?.item === "drink" ? stored : undefined;
  const [portion, setPortion] = useState<Portion | null>(food?.portion ?? null);

  return (
    <div className="space-y-2">
      <ChoiceGroup
        name="item"
        label={t("fields.item")}
        options={ITEMS.map((value) => ({ value, label: said(`item.${value}`) }))}
        value={item}
        onChange={setItem}
        error={issueForIn(words, issues, "details.item")}
      />
      {item === "food" ? (
        <ChoiceGroup
          name="portion"
          label={t("fields.portion")}
          required
          layout="five"
          options={PORTIONS.map((value) => ({
            value,
            label: said(`portion.${value}`),
            short: value === "none" || value === "all" ? t(`portionBox.${value}`) : PORTION_SHORT[value],
          }))}
          value={portion}
          onChange={setPortion}
          error={issueForIn(words, issues, "details.portion")}
        />
      ) : (
        <AmountField
          name="volume"
          label={t("fields.amount")}
          required
          stored={drink?.volume}
          units={units}
          error={amountIssue(issues, "volume", units, words)}
        />
      )}
      {when}
      <Field label={t("fields.what")} kind="input" error={issueForIn(words, issues, "title")}>
        {(control) => (
          <input
            {...control}
            name="title"
            maxLength={TIMELINE_LIMITS.title}
            defaultValue={storedTitle ?? ""}
            placeholder={item === "food" ? t("fields.whatFoodHint") : t("fields.whatDrinkHint")}
            autoComplete="off"
          />
        )}
      </Field>
      {item === "food" && (
        <AmountField
          name="energy"
          label={t("fields.energy")}
          stored={food?.energy}
          units={units}
          error={amountIssue(issues, "energy", units, words)}
        />
      )}
    </div>
  );
}

/**
 * One amount, typed in the user's unit with the unit beside it (the same
 * input as a vital's number), and the stored value it started from, so an
 * untouched amount saves unchanged.
 */
function AmountField({
  name,
  label,
  required,
  stored,
  units,
  error,
}: {
  name: "energy" | "volume";
  label: string;
  required?: boolean;
  stored?: number | null;
  units: UnitChoices;
  error?: string;
}) {
  return (
    <>
      <Field label={label} required={required} error={error}>
        {(control) => (
          <label className={`input w-full ${error ? "input-error" : ""}`}>
            <input
              {...control}
              name={name}
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              defaultValue={amountInputValue(name, stored, units)}
            />
            <span className="label">{measureUnitLabel(name, units)}</span>
          </label>
        )}
      </Field>
      {stored != null && <input type="hidden" name={storedAmountName(name)} value={stored} />}
    </>
  );
}

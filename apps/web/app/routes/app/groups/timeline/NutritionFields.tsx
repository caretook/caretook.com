import type { ReactNode } from "react";
import type { FieldIssue } from "~/lib/core/api";
import type { AmountShown } from "./nutritionAmounts";
import type { NutritionDetails, Portion, UnitChoices } from "@caretook/data/schema";

import { useId, useState } from "react";
import { nutritionText, timelineForms } from "@caretook/data/i18n";
import { measureUnitLabel, PORTIONS, TIMELINE_LIMITS } from "@caretook/data/schema";
import { ChoiceGroup, Field } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { useFoodList } from "~/lib/timeline/useFoodList";
import { titleTyped, useNutritionTitles } from "~/lib/timeline/nutritionTitles.sync";
import { storedAmountName } from "./entryFormData";
import { amountIssue, issueForIn } from "./formIssues";
import { useCalories, useDrinkAmount, useOtherTotals } from "./nutritionAmounts";
import { StoredNutrients } from "./StoredNutrients";

/** What each portion's box draws; its full words (`nutritionText`) name it. */
const PORTION_SHORT: Partial<Record<Portion, string>> = { quarter: "¼", half: "½", threeQuarters: "¾" };

type Item = NutritionDetails["item"];
const ITEMS: readonly Item[] = ["food", "drink"];

/**
 * A nutrition entry's own fields, the required ones first: Food or Drink, a
 * food's portion eaten or a drink's amount, and `when`; then what it was (the
 * entry's title) and its estimated energy, both optional. Amounts are
 * typed in the user's `units`; entryFormData converts them back to kcal and mL.
 * A food's energy is what was eaten, so it follows the portion, and so do the
 * other totals an entry holds, which show under it (`StoredNutrients`).
 *
 * What suggests the group's past foods, or drinks, then plain everyday ones (a native `datalist`). A
 * change that makes it one of them fills in the number from last time, and a
 * change that no longer does takes that number back; a typed one is left alone.
 * Switching Food and Drink looks a What typed here up again.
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
  const drink = stored?.item === "drink" ? stored : undefined;
  const calories = useCalories(stored, item, units);
  const others = useOtherTotals(stored, item);
  const volume = useDrinkAmount(drink?.volume, units);
  const { id: groupId } = useGroup();
  const titles = useNutritionTitles(groupId);
  const listed = useFoodList();
  // One list: what the group has logged first, and a name both have once, as the group's.
  const suggested = [
    ...titles[item].map(({ title }) => title),
    ...listed.flatMap(({ name, item: of }) => (of === item && !titleTyped(titles[item], name) ? [name] : [])),
  ];
  const listId = useId();
  // What as the person last changed it; null while it's as the form opened.
  const [typed, setTyped] = useState<string | null>(null);
  const suggestFor = (as: Item, text: string) => {
    const past = titleTyped(titles[as], text);
    calories.suggest(
      as === "food" && past?.portion && past.amount !== null
        ? { kcal: past.amount, portion: past.portion }
        : null,
    );
    volume.suggest(as === "drink" ? (past?.amount ?? null) : null);
  };

  return (
    <div className="space-y-2">
      <ChoiceGroup
        name="item"
        label={t("fields.item")}
        options={ITEMS.map((value) => ({ value, label: said(`item.${value}`) }))}
        value={item}
        onChange={(picked) => {
          setItem(picked);
          if (typed !== null) suggestFor(picked, typed);
        }}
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
          value={calories.portion}
          onChange={(portion) => {
            calories.pickPortion(portion);
            others.pickPortion(portion);
          }}
          error={issueForIn(words, issues, "details.portion")}
        />
      ) : (
        <AmountField
          name="volume"
          label={t("fields.amount")}
          required
          amount={volume.amount}
          onType={volume.type}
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
            onChange={(e) => {
              setTyped(e.currentTarget.value);
              suggestFor(item, e.currentTarget.value);
            }}
            list={listId}
            placeholder={item === "food" ? t("fields.whatFoodHint") : t("fields.whatDrinkHint")}
            autoComplete="off"
          />
        )}
      </Field>
      <datalist id={listId}>
        {suggested.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <AmountField
        name="energy"
        label={t("fields.energy")}
        amount={calories.amount}
        onType={calories.type}
        units={units}
        error={amountIssue(issues, "energy", units, words)}
      />
      <StoredNutrients
        item={item}
        totals={others.totals}
        issues={issues}
        onRemove={others.remove}
        onPutBack={others.putBack}
      />
    </div>
  );
}

/**
 * One amount, typed in the user's unit with the unit beside it (the same
 * input as a vital's number), and the canonical value the form itself put
 * there, so an amount nobody retyped saves exactly.
 */
function AmountField({
  name,
  label,
  required,
  amount,
  onType,
  units,
  error,
}: {
  name: "energy" | "volume";
  label: string;
  required?: boolean;
  amount: AmountShown;
  onType: (text: string) => void;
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
              className={`${control.className ?? ""} no-stepper`}
              name={name}
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={amount.text}
              onChange={(e) => onType(e.currentTarget.value)}
            />
            <span className="label">{measureUnitLabel(name, units)}</span>
          </label>
        )}
      </Field>
      {amount.put !== null && <input type="hidden" name={storedAmountName(name)} value={amount.put} />}
    </>
  );
}

import type { ReactNode } from "react";
import type { MedicationType } from "@caretook/data/schema";
import type { DraftLine, IngredientDraft } from "~/lib/medications/ingredientDraft";

import { medications } from "@caretook/data/i18n";
import { shownIngredientName } from "@caretook/data/domain";
import { INGREDIENT_LIMITS } from "@caretook/data/schema";
import { X } from "lucide-react";
import { useCallback, useEffect, useRef } from "react";
import { ADD_ROW_LOOK, AddRow, Button, dismissToast, Field, IconButton, toast } from "~/components/ui";
import { FIELD_LABEL } from "~/components/ui/styles";
import { useText } from "~/lib/i18n/useText";
import { addLine, putBack, removeLine, spreadStrength } from "~/lib/medications/ingredientDraft";
import { useDrugNames } from "~/lib/medications/drugNames";
import { FIELD } from "~/lib/medications/medicationFormData";
import { ingredientNameSuggestions } from "~/lib/medications/medicationNames";
import { SuggestingNameBox } from "./SuggestingNameBox";

/** Where focus goes once the lines have changed: a line's box or button, or the add button. */
type FocusTarget = { key: string; control: "name" | "remove" } | "last" | "add";

/**
 * What is in the medication and how strong: the one control for it. A plain
 * one has the Strength box (`box`, the form's own field) with Add ingredient
 * under it. Once a line is added the lines take the box's place, so a strength
 * is never typed twice: a name and a strength each, Remove (with Undo, and
 * no question asked), and what the amounts are for. A name box suggests single
 * substances, supplements too, of the chosen `type` alone, never a brand or a combination. The form holds the draft:
 * the name field warns of an allergy by its names, and a picked name fills it.
 */
export function IngredientFields({
  draft,
  onChange,
  box,
  hadLines,
  untouched,
  medicationName,
  type: chosen,
  note,
}: {
  draft: IngredientDraft;
  onChange: (change: (draft: IngredientDraft) => IngredientDraft) => void;
  /** The Strength field, shown while there are no lines. */
  box: ReactNode;
  /** The medication was saved with lines: with all of them removed, the form still says so to the save. */
  hadLines: boolean;
  /** A saved medication's lines, as the form opened with them: the save leaves them out. */
  untouched: boolean;
  /** The name as it stands in the form now. */
  medicationName: () => string;
  /** The type chosen in the form, null for none. */
  type: MedicationType | null;
  /** What stands under the lines, or under the Strength box: the other medicines that hold some of it. */
  note?: ReactNode;
}) {
  const t = useText(medications);
  const boxRef = useRef<HTMLDivElement>(null);
  const focusNext = useRef<FocusTarget | null>(null);
  const { lines } = draft;
  const { ingredientsFor } = useDrugNames();
  const known = ingredientsFor(chosen);
  const suggest = useCallback((typed: string) => ingredientNameSuggestions(typed, known), [known]);

  useEffect(() => {
    const target = focusNext.current;
    focusNext.current = null;
    if (!target) return;
    const last = lines.at(-1)?.key;
    const { key, control } =
      typeof target === "object"
        ? target
        : target === "last" && last
          ? { key: last, control: "name" as const }
          : { key: null, control: "add" as const };
    boxRef.current
      ?.querySelector<HTMLElement>(
        key
          ? `[data-ingredient-line="${key}"] ${control === "name" ? `input[name="${FIELD.ingredientName}"]` : "[data-focus='remove']"}`
          : "[data-add-ingredient]",
      )
      ?.focus();
  }, [lines]);

  // A removal's Undo is of this form's draft: it goes with the form.
  const undos = useRef<string[]>([]);
  useEffect(() => {
    const shown = undos.current;
    return () => shown.forEach(dismissToast);
  }, []);

  const type = (key: string, field: "name" | "strength", value: string) =>
    onChange((now) => ({
      ...now,
      lines: now.lines.map((line) => (line.key === key ? { ...line, [field]: value } : line)),
    }));

  const remove = (line: DraftLine, index: number) => {
    const next = lines[index + 1] ?? lines[index - 1];
    focusNext.current = next ? { key: next.key, control: "remove" } : "add";
    const name = medicationName();
    onChange((now) => removeLine(now, line.key, name));
    const said = shownIngredientName(line.name.trim()) || line.strength.trim();
    undos.current.push(
      toast({
        message: said ? t("ingredients.removed", { name: said }) : t("ingredients.removedBlank"),
        undo: () => {
          focusNext.current = { key: line.key, control: "remove" };
          onChange((now) => putBack(now, line, index));
        },
        data: { "data-ingredient-removed": "" },
      }),
    );
  };

  const add = lines.length < INGREDIENT_LIMITS.lines && (
    <AddRow ruled={false} className="pt-2">
      <Button
        {...ADD_ROW_LOOK}
        onClick={() => {
          focusNext.current = "last";
          onChange(addLine);
        }}
        data-add-ingredient=""
      >
        {t("ingredients.add")}
      </Button>
    </AddRow>
  );

  if (!lines.length)
    return (
      <div ref={boxRef} data-ingredients="none">
        {box}
        {note}
        {hadLines && <input type="hidden" name={FIELD.ingredientsPer} value="" />}
        {add}
      </div>
    );
  return (
    <div ref={boxRef} role="group" aria-label={t("ingredients.title")} data-ingredients="lines">
      <div className="grid grid-cols-[minmax(0,1fr)_7rem_2rem] gap-x-2" aria-hidden="true">
        <span className={`${FIELD_LABEL} text-xs`}>{t("ingredients.name")}</span>
        <span className={`${FIELD_LABEL} text-xs`}>{t("form.strength")}</span>
      </div>
      <ul className="space-y-2">
        {lines.map((line, index) => {
          const number = index + 1;
          return (
            <li
              key={line.key}
              className="grid grid-cols-[minmax(0,1fr)_7rem_2rem] items-center gap-x-2"
              data-ingredient-line={line.key}
            >
              <SuggestingNameBox
                label={t("ingredients.nameLabel", { number })}
                placeholder={index ? undefined : t("ingredients.nameHint")}
                value={line.name}
                onChange={(name) => type(line.key, "name", name)}
                suggest={suggest}
                control={{
                  id: `ingredient-${line.key}`,
                  name: FIELD.ingredientName,
                  maxLength: INGREDIENT_LIMITS.name,
                }}
              />
              <input
                className="input w-full"
                name={FIELD.ingredientStrength}
                aria-label={t("ingredients.strengthLabel", { number })}
                value={line.strength}
                onChange={(event) => type(line.key, "strength", event.target.value)}
                onBlur={index ? undefined : () => onChange((now) => spreadStrength(now, medicationName()))}
                maxLength={INGREDIENT_LIMITS.strength}
                placeholder={index ? undefined : t("form.strengthHint")}
                autoComplete="off"
                data-focus="strength"
              />
              <IconButton
                label={
                  line.name.trim()
                    ? t("ingredients.remove", { name: shownIngredientName(line.name.trim()) })
                    : t("ingredients.removeBlank", { number })
                }
                icon={X}
                onPress={() => remove(line, index)}
                data-focus="remove"
              />
            </li>
          );
        })}
      </ul>
      {note}
      {add}
      {untouched && <input type="hidden" name={FIELD.ingredientsUntouched} value="1" />}
      <Field label={t("ingredients.per")} kind="input">
        {(control) => (
          <input
            {...control}
            name={FIELD.ingredientsPer}
            value={draft.per}
            onChange={(event) => onChange((now) => ({ ...now, per: event.target.value }))}
            maxLength={INGREDIENT_LIMITS.per}
            placeholder={t("ingredients.perHint")}
            autoComplete="off"
          />
        )}
      </Field>
    </div>
  );
}

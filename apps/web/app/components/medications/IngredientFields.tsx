import type { ReactNode } from "react";
import type { MedicationType } from "@caretook/data/schema";
import type { DraftLine, IngredientDraft } from "~/lib/medications/ingredientDraft";

import { medications } from "@caretook/data/i18n";
import { shownIngredientName } from "@caretook/data/domain";
import { INGREDIENT_LIMITS } from "@caretook/data/schema";
import { X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ADD_ROW_LOOK, AddRow, Button, dismissToast, Field, IconButton, toast } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { addLine, putBack, removeLine, spreadStrength } from "~/lib/medications/ingredientDraft";
import { useDrugNames } from "~/lib/medications/drugNames";
import { FIELD } from "~/lib/medications/medicationFormData";
import { ingredientNameSuggestions } from "~/lib/medications/medicationNames";
import { IngredientTable } from "./IngredientTable";
import { SuggestingNameBox } from "./SuggestingNameBox";

/** The most names suggested for a line: its list is open over the lines under it, and leaves them in sight. */
const SUGGESTED = 4;

/** Where focus goes once the lines have changed: a line's box, the line itself, or the add button. */
type FocusTarget = { key: string; control: "name" | "amount" | "line" } | "added" | "add";

/**
 * What is in the medication and how strong: the one control for it. A plain
 * one has the Strength box (`box`, the form's own field) with Add ingredient
 * under it. Once a line is added the lines take the box's place, so a strength
 * is never typed twice: the one table (`IngredientTable`), and what the amounts
 * are for. A line tapped opens in its place, one at a time: its name and its amount in boxes, the cursor in the one
 * tapped, and Remove (with Undo, and no question asked). A name box suggests single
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
  const suggest = useCallback((typed: string) => ingredientNameSuggestions(typed, known, SUGGESTED), [known]);
  /** The line whose boxes show. */
  const [openAt, setOpenAt] = useState<string | null>(null);
  // A line added opens as it comes.
  const [had, setHad] = useState<number | null>(null);
  if (had !== null && lines.length > had) {
    setHad(null);
    setOpenAt(lines.at(-1)!.key);
  }

  useEffect(() => {
    const next = focusNext.current;
    focusNext.current = null;
    const target = next === "added" && openAt ? { key: openAt, control: "name" as const } : next;
    if (!target || target === "added") return;
    const within = {
      name: `input[name="${FIELD.ingredientName}"]`,
      amount: `input[name="${FIELD.ingredientStrength}"]`,
      line: "> button",
    };
    boxRef.current
      ?.querySelector<HTMLElement>(
        target === "add"
          ? "[data-add-ingredient]"
          : `[data-ingredient="${target.key}"] ${within[target.control]}`,
      )
      ?.focus();
  }, [lines, openAt]);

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
    focusNext.current = next ? { key: next.key, control: "line" } : "add";
    setOpenAt(null);
    const name = medicationName();
    onChange((now) => removeLine(now, line.key, name));
    const said = shownIngredientName(line.name.trim()) || line.strength.trim();
    undos.current.push(
      toast({
        message: said ? t("ingredients.removed", { name: said }) : t("ingredients.removedBlank"),
        undo: () => {
          focusNext.current = { key: line.key, control: "line" };
          onChange((now) => putBack(now, line, index));
        },
        data: { "data-ingredient-removed": "" },
      }),
    );
  };

  const boxes = (line: DraftLine, index: number) => {
    const number = index + 1;
    return (
      <div className="grid grid-cols-[minmax(0,1fr)_7rem_2.5rem] items-center gap-x-2 py-1">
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
          className="size-10"
          onPress={() => remove(line, index)}
          data-focus="remove"
        />
      </div>
    );
  };
  const add = lines.length < INGREDIENT_LIMITS.lines && (
    <AddRow ruled={false} className="pt-2">
      <Button
        {...ADD_ROW_LOOK}
        onClick={() => {
          focusNext.current = "added";
          setHad(lines.length);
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
      <IngredientTable
        className="pt-2"
        onTap={(key, column) => {
          focusNext.current = { key, control: column };
          setOpenAt(key);
        }}
        lines={lines.map((line, index) => {
          const number = index + 1;
          return {
            key: line.key,
            name: shownIngredientName(line.name.trim()) || t("ingredients.nameLabel", { number }),
            amount: line.strength.trim(),
            ...(line.key === openAt
              ? { open: boxes(line, index) }
              : {
                  // A line at rest is saved with the rest.
                  kept: (
                    <>
                      <input type="hidden" name={FIELD.ingredientName} value={line.name} />
                      <input type="hidden" name={FIELD.ingredientStrength} value={line.strength} />
                    </>
                  ),
                }),
          };
        })}
      />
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

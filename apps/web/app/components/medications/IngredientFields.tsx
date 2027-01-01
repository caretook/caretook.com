import type { ReactNode } from "react";
import type { MedicationType } from "@caretook/data/schema";
import type { DraftLine, IngredientDraft } from "~/lib/medications/ingredientDraft";

import { common, medications, scan } from "@caretook/data/i18n";
import { shownIngredientName } from "@caretook/data/domain";
import { INGREDIENT_LIMITS } from "@caretook/data/schema";
import { useCallback, useEffect, useRef, useState } from "react";
import { ASIDE } from "~/components/scan/aside";
import { ADD_ROW_LOOK, AddRow, Button, dismissToast, Field, toast } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import {
  addLine,
  isLineInDoubt,
  putBack,
  removeLine,
  spreadStrength,
} from "~/lib/medications/ingredientDraft";
import { useDrugNames } from "~/lib/medications/drugNames";
import { FIELD } from "~/lib/medications/medicationFormData";
import { ingredientNameSuggestions } from "~/lib/medications/medicationNames";
import { IngredientTable } from "./IngredientTable";
import { SuggestingNameBox } from "./SuggestingNameBox";

/** The most names suggested for a line: its list is open over the lines under it, and leaves them in sight. */
const SUGGESTED = 4;

/** Where focus goes once the lines have changed: a line's box or card, the line itself, or the add button. */
type FocusTarget = { key: string; control: "name" | "strength" | "card" | "line" } | "added" | "add";
/** What of an open line is typed: nothing until the person says what to change; both of a new one. */
type Typing = "name" | "strength" | "both";
const SENT = { name: FIELD.ingredientName, strength: FIELD.ingredientStrength } as const;

/**
 * What is in the medication and how strong: the one control for it. A plain
 * one has the Strength box (`box`, the form's own field) with Add ingredient
 * under it. Once a line is added the lines take the box's place, so a strength
 * is never typed twice: the one table (`IngredientTable`), and what the amounts
 * are for. A line tapped opens in its place, one at a time, as a scanned label's does: a card that asks what to
 * change, the amount or the name, each then typed in its one box, or takes the line away (with Undo, and no
 * question asked). A new line opens with both boxes. A name box suggests single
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
  const shared = useText(common);
  const scanned = useText(scan);
  const boxRef = useRef<HTMLDivElement>(null);
  const focusNext = useRef<FocusTarget | null>(null);
  const { lines } = draft;
  const { ingredientsFor } = useDrugNames();
  const known = ingredientsFor(chosen);
  const suggest = useCallback((typed: string) => ingredientNameSuggestions(typed, known, SUGGESTED), [known]);
  /** The line whose card shows. */
  const [open, setOpen] = useState<{ key: string; typing: Typing | null } | null>(null);
  // A line added opens as it comes.
  const [had, setHad] = useState<number | null>(null);
  if (had !== null && lines.length > had) {
    setHad(null);
    setOpen({ key: lines.at(-1)!.key, typing: "both" });
  }

  useEffect(() => {
    const next = focusNext.current;
    focusNext.current = null;
    const target = next === "added" && open ? { key: open.key, control: "name" as const } : next;
    if (!target || target === "added") return;
    const within = {
      name: `input[name="${FIELD.ingredientName}"]`,
      strength: `input[name="${FIELD.ingredientStrength}"]`,
      card: "[data-ingredient-change]",
      line: "> button",
    };
    boxRef.current
      ?.querySelector<HTMLElement>(
        target === "add"
          ? "[data-add-ingredient]"
          : `[data-ingredient="${target.key}"] ${within[target.control]}`,
      )
      ?.focus();
  }, [lines, open]);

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
    setOpen(null);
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

  /** The line typed in is done with: it is a line again, saved with the form. */
  const done = (line: DraftLine) => {
    focusNext.current = { key: line.key, control: "line" };
    setOpen(null);
    // Looked at, whatever they left there.
    if (isLineInDoubt(line))
      onChange((now) => ({
        ...now,
        lines: now.lines.map((one) => (one.key === line.key ? { ...one, doubt: undefined } : one)),
      }));
  };
  /** A line's values as the form sends them, where no box holds them. */
  const held = (field: keyof typeof SENT, line: DraftLine) => (
    <input type="hidden" name={SENT[field]} value={line[field]} />
  );
  const card = (line: DraftLine, index: number, typing: Typing | null) => {
    const number = index + 1;
    const name = shownIngredientName(line.name.trim());
    const removal = (
      <Button
        variant="outlined"
        className={`${ASIDE} min-h-12`}
        aria-label={name ? t("ingredients.remove", { name }) : t("ingredients.removeBlank", { number })}
        onClick={() => remove(line, index)}
        data-ingredient-remove=""
      >
        {t("ingredients.removeThis")}
      </Button>
    );
    const change = (field: "name" | "strength", label: string) => (
      <Button
        variant="outlined"
        className="bg-base-100 min-h-12"
        onClick={() => {
          focusNext.current = { key: line.key, control: field };
          setOpen({ key: line.key, typing: field });
        }}
        data-ingredient-change={field}
      >
        {label}
      </Button>
    );
    return (
      <div className="bg-base-200 rounded-box mb-2 space-y-3 p-4" data-ingredient-card={typing ?? ""}>
        {!typing && (
          <p className="wrap-anywhere">
            <span className="font-semibold">{name || t("ingredients.nameLabel", { number })}</span>
            {line.strength.trim() && <span className="text-muted">{` · ${line.strength.trim()}`}</span>}
          </p>
        )}
        {typing === "name" || typing === "both" ? (
          <SuggestingNameBox
            label={t("ingredients.nameLabel", { number })}
            placeholder={index ? undefined : t("ingredients.nameHint")}
            value={line.name}
            onChange={(value) => type(line.key, "name", value)}
            suggest={suggest}
            control={{
              id: `ingredient-${line.key}`,
              name: FIELD.ingredientName,
              maxLength: INGREDIENT_LIMITS.name,
            }}
          />
        ) : (
          held("name", line)
        )}
        {typing === "strength" || typing === "both" ? (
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
          />
        ) : (
          held("strength", line)
        )}
        <div className={`flex flex-wrap gap-2 ${typing ? "justify-end" : ""}`}>
          {typing ? (
            <>
              {typing === "both" && removal}
              <Button
                variant="outlined"
                className="bg-base-100 min-h-12"
                onClick={() => done(line)}
                data-ingredient-done=""
              >
                {shared("actions.done")}
              </Button>
            </>
          ) : (
            <>
              {change(
                "strength",
                t(line.strength.trim() ? "ingredients.changeAmount" : "ingredients.addTheAmount"),
              )}
              {change("name", t("ingredients.changeName"))}
              {removal}
            </>
          )}
        </div>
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
        onTap={(key) => {
          const line = lines.find((one) => one.key === key);
          const blank = !line?.name.trim() && !line?.strength.trim();
          focusNext.current = { key, control: blank ? "name" : "card" };
          setOpen({ key, typing: blank ? "both" : null });
        }}
        lines={lines.map((line, index) => {
          const number = index + 1;
          return {
            key: line.key,
            name: shownIngredientName(line.name.trim()) || t("ingredients.nameLabel", { number }),
            amount: line.strength.trim(),
            // As a scanned label's check says it.
            ...(isLineInDoubt(line) && {
              look: true,
              under: scanned(line.strength.trim() ? "check.table.notSure" : "check.table.notRead"),
            }),
            ...(line.key === open?.key
              ? { open: card(line, index, open.typing) }
              : {
                  // A line at rest is saved with the rest.
                  kept: (
                    <>
                      {held("name", line)}
                      {held("strength", line)}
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

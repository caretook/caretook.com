import type { FieldIssue } from "~/lib/core/api";
import type { OtherTotals } from "@caretook/data/domain";
import type { NutritionDetails } from "@caretook/data/schema";

import { timelineForms } from "@caretook/data/i18n";
import { firstIngredients, nutrientLines, servingLine } from "@caretook/data/schema";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, dismissToast, IconButton, toast } from "~/components/ui";
import { FIELD_ERROR } from "~/components/ui/styles";
import { keepUnits } from "~/lib/core/keepUnits";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { storedTotalsIssue } from "./formIssues";

/**
 * The totals a food or drink holds beside its calories, which only a connected
 * assistant writes: shown so that no number sits there unseen, and removed all
 * at once (Undo, no question asked). The serving they came from is first, then
 * a line each in the label's order; past the first few they wait behind Show
 * all, as a medication's ingredients do. Hidden inputs carry them to the save.
 */
export function StoredNutrients({
  item,
  totals,
  issues,
  onRemove,
  onPutBack,
}: {
  item: NutritionDetails["item"];
  /** As they'd be saved now; empty once removed. */
  totals: OtherTotals;
  issues: FieldIssue[];
  onRemove: () => void;
  onPutBack: () => void;
}) {
  const t = useText(timelineForms);
  const words = useWords();
  const [all, setAll] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  // A removal's Undo is of this form's fields: it goes with them.
  const undos = useRef<string[]>([]);
  useEffect(() => {
    const shown = undos.current;
    return () => shown.forEach(dismissToast);
  }, []);

  const serving = servingLine(totals, words);
  const lines = nutrientLines(totals, words);
  const shown = all ? lines : firstIngredients(lines);
  const issue = storedTotalsIssue(issues, item, words);

  const remove = () => {
    onRemove();
    // Its button goes with the block: focus stays here, not at the page's top.
    boxRef.current?.focus();
    undos.current.push(
      toast({
        message: t("otherTotals.removed"),
        undo: onPutBack,
        data: { "data-other-totals-removed": "" },
      }),
    );
  };

  return (
    <div ref={boxRef} tabIndex={-1} className="outline-none">
      {(serving || lines.length > 0) && (
        <div
          role="group"
          aria-label={t("otherTotals.title")}
          className="text-muted space-y-1 text-xs"
          data-other-totals=""
        >
          <div className="flex min-h-11 items-center justify-between gap-2">
            <span>{t("otherTotals.title")}</span>
            <IconButton label={t("otherTotals.remove")} icon={X} onPress={remove} hitArea />
          </div>
          <ul className="space-y-1">
            {serving && <TotalLine name={serving.name} amount={serving.amount} />}
            {shown.map((line) => (
              <TotalLine key={line.nutrient} name={line.name} amount={line.amount} depth={line.depth} />
            ))}
          </ul>
          {shown.length < lines.length && (
            <Button variant="link" onClick={() => setAll(true)} data-show-totals="">
              {t("otherTotals.showAll", { count: lines.length })}
            </Button>
          )}
          {issue && (
            <p role="alert" className={FIELD_ERROR}>
              {issue}
            </p>
          )}
        </div>
      )}
      <input
        type="hidden"
        name="nutrients"
        value={totals.nutrients ? JSON.stringify(totals.nutrients) : ""}
      />
      <input type="hidden" name="serving" value={totals.serving ?? ""} />
      <input type="hidden" name="servings" value={totals.servings ?? ""} />
    </div>
  );
}

/** One total: its name, a step in for each total it is part of (`depth`), and its amount at the end of the line. */
function TotalLine({ name, amount, depth = 0 }: { name: string; amount: string; depth?: number }) {
  return (
    <li className={`flex justify-between gap-4 ${["", "ps-4", "ps-8"][depth] ?? "ps-8"}`} data-total="">
      <span>{name}</span>
      <span className="min-w-0 text-end wrap-break-word tabular-nums">{keepUnits(amount)}</span>
    </li>
  );
}

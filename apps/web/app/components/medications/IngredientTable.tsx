import type { MouseEvent, ReactNode } from "react";

import { medications } from "@caretook/data/i18n";
import { ChevronRight } from "lucide-react";
import { useEffect, useRef } from "react";
import { keepUnits } from "~/lib/core/keepUnits";
import { useText } from "~/lib/i18n/useText";

/** One ingredient, as a line of the table. */
export type TableLine = {
  key: string;
  name: string;
  amount: string;
  /** Under the name: what is to be said of its amount ("Not read", "You typed it"). */
  under?: string;
  /** Its amount is still to be looked at: the line stands out. */
  look?: boolean;
  /** In the line's place while it is open: the question about it, or its boxes. */
  open?: ReactNode;
  /** Which of a check's answers it is, for the check to find its line by. */
  thing?: string;
  /** What stays in the page with it, unseen (a form's values). */
  kept?: ReactNode;
};

/**
 * What is in a medication: two columns, the amounts lined up at the right. The one display of the ingredients, on
 * the medication's page (nothing to tap, its lines closer), in a scanned label's check and in the form, where the
 * whole of a line is one thing to tap (`onTap`, told which column was) and the line opens in its place (`open`).
 */
export function IngredientTable({
  lines,
  onTap,
  disabled,
  className = "",
}: {
  lines: readonly TableLine[];
  onTap?: (key: string, column: "name" | "amount") => void;
  disabled?: boolean;
  className?: string;
}) {
  const t = useText(medications);
  const root = useRef<HTMLDivElement>(null);
  // A line that closes takes what had the focus with it: the focus goes to the line, never nowhere.
  const openAt = lines.find((line) => line.open !== undefined)?.key;
  const wasOpen = useRef(openAt);
  useEffect(() => {
    const was = wasOpen.current;
    wasOpen.current = openAt;
    if (!was || was === openAt || document.activeElement !== document.body) return;
    root.current
      ?.querySelector<HTMLElement>(`[data-ingredient="${CSS.escape(was)}"] > button`)
      ?.focus({ preventScroll: true });
  }, [openAt]);
  const columns = `grid items-center gap-x-3 ${onTap ? "grid-cols-[minmax(0,1fr)_fit-content(50%)_1rem]" : "grid-cols-[minmax(0,1fr)_fit-content(50%)]"}`;
  const cells = ({ name, amount, under, look }: TableLine) => (
    <>
      <span className="min-w-0 leading-tight wrap-anywhere">
        {name}
        {under && <span className="text-muted block text-xs">{under}</span>}
      </span>{" "}
      <span className="text-end leading-tight tabular-nums wrap-anywhere" data-ingredient-amount="">
        {amount ? (
          keepUnits(amount)
        ) : (
          <span className={look ? "text-warning-ink font-semibold" : "text-muted"}>
            {t(onTap ? "ingredients.addAmount" : "ingredients.noAmount")}
          </span>
        )}
      </span>
      {onTap && <ChevronRight aria-hidden="true" className="text-muted size-4" />}
    </>
  );
  return (
    <div ref={root} className={className} data-ingredient-list="">
      <div
        aria-hidden="true"
        className={`${columns} text-muted border-base-300 border-b pb-1 text-sm font-medium`}
      >
        <span>{t("ingredients.name")}</span>
        <span className="text-end">{t("ingredients.amount")}</span>
      </div>
      <ul className="divide-base-300 divide-y">
        {lines.map((line) => (
          <li key={line.key} data-ingredient={line.key} data-scan-answered-thing={line.thing}>
            {line.kept}
            {line.open ??
              (onTap ? (
                <button
                  type="button"
                  className={`${columns} hover:bg-base-200 active:bg-base-300 motion-colors min-h-10 w-full py-0.5 text-start ${line.look ? "bg-warning/10" : ""}`}
                  aria-label={
                    line.amount
                      ? t("ingredients.edit", { name: line.name, amount: line.amount })
                      : t("ingredients.addAmountOf", { name: line.name })
                  }
                  disabled={disabled}
                  onClick={(event: MouseEvent<HTMLElement>) =>
                    onTap(
                      line.key,
                      (event.target as Element).closest("[data-ingredient-amount]") ? "amount" : "name",
                    )
                  }
                >
                  {cells(line)}
                </button>
              ) : (
                <div className={`${columns} min-h-8 py-0.5`}>{cells(line)}</div>
              ))}
          </li>
        ))}
      </ul>
    </div>
  );
}

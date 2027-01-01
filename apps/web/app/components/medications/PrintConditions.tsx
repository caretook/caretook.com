import type { ConditionLike, ConditionState } from "~/lib/profiles/conditions";

import { useId } from "react";
import { medications } from "@caretook/data/i18n";
import { sheetType } from "~/components/print/sheetType";
import { PaperText } from "~/components/print/PaperText";
import { useText } from "~/lib/i18n/useText";
import { conditionText } from "~/lib/profiles/conditions";

/**
 * The printed medication sheets' conditions block, under the allergies: each
 * active condition ("Type 2 diabetes (since 2015)") or "No known conditions".
 * Left out when conditions aren't recorded (or all are past), so a blank is
 * never read as none.
 */
export function PrintConditions({
  state,
  split,
}: {
  state: ConditionState<ConditionLike>;
  /** On paper, the items from this one on stand in a second column. */
  split?: number;
}) {
  // A page can print the block more than once, so each copy names its own heading.
  const t = useText(medications);
  const headingId = useId();
  if (state.kind === "notRecorded" || (state.kind === "recorded" && !state.active.length)) return null;
  return (
    <section
      aria-labelledby={headingId}
      className="border-base-content/40 space-y-1 break-inside-avoid border px-3 py-2"
      data-print-section="print-conditions"
      data-print-conditions={state.kind}
    >
      <h2 id={headingId} className={`text-base font-semibold ${sheetType.boxHeading}`}>
        {t("conditions.title")}
      </h2>
      {state.kind === "recorded" ? (
        <div className={split ? "print:grid print:grid-cols-2 print:gap-x-[4mm]" : undefined}>
          {[state.active.slice(0, split), split ? state.active.slice(split) : []].map(
            (part, i) =>
              part.length > 0 && (
                <ul key={i} className={`list-disc ps-5 text-sm print:ps-[1.3em] ${sheetType.body}`}>
                  {part.map((c) => (
                    <li key={c.id} data-print-condition>
                      <PaperText>{conditionText(c)}</PaperText>
                    </li>
                  ))}
                </ul>
              ),
          )}
        </div>
      ) : (
        <p className={`text-sm font-semibold ${sheetType.body}`}>{t("conditions.none")}</p>
      )}
    </section>
  );
}

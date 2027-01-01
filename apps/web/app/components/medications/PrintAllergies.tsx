import type { AllergyState } from "~/lib/medications/allergies";

import { useId } from "react";
import { medications } from "@caretook/data/i18n";
import { sheetType } from "~/components/print/sheetType";
import { PaperText } from "~/components/print/PaperText";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { allergySummary, allergyText } from "~/lib/medications/allergies";

/**
 * The printed sheets' allergies block, at their top: each allergy on file
 * ("Penicillin (hives, severe)"), or "No known allergies", or "Allergies not
 * recorded", so an empty block is never read as none.
 */
export function PrintAllergies({
  state,
  split,
}: {
  state: AllergyState;
  /** On paper, the items from this one on stand in a second column. */
  split?: number;
}) {
  // A page can print the block more than once, so each copy names its own heading.
  const t = useText(medications);
  const words = useWords();
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="border-base-content/40 space-y-1 break-inside-avoid border-2 px-3 py-2"
      data-print-section="print-allergies"
      data-print-allergies={state.kind}
    >
      <h2 id={headingId} className={`text-base font-semibold ${sheetType.boxHeading}`}>
        {t("allergies.title")}
      </h2>
      {state.kind === "recorded" ? (
        <div className={split ? "print:grid print:grid-cols-2 print:gap-x-[4mm]" : undefined}>
          {[state.allergies.slice(0, split), split ? state.allergies.slice(split) : []].map(
            (part, i) =>
              part.length > 0 && (
                <ul key={i} className={`list-disc ps-5 text-sm print:ps-[1.3em] ${sheetType.body}`}>
                  {part.map((a) => (
                    <li
                      key={a.id}
                      className={a.severity === "severe" ? "font-semibold" : undefined}
                      data-print-allergy
                    >
                      <PaperText>{allergyText(a, words)}</PaperText>
                    </li>
                  ))}
                </ul>
              ),
          )}
        </div>
      ) : (
        <p className={`text-sm font-semibold ${sheetType.body}`}>{allergySummary(state, words)}</p>
      )}
    </section>
  );
}

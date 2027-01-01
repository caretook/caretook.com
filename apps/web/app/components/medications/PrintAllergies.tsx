import type { AllergyState } from "~/lib/medications/allergies";

import { useId } from "react";
import { medications } from "@caretook/data/i18n";
import { sheetType } from "~/components/print/sheetType";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { allergySummary, allergyText } from "~/lib/medications/allergies";

/**
 * The printed sheets' allergies block, at their top: each allergy on file
 * ("Penicillin (hives, severe)"), or "No known allergies", or "Allergies not
 * recorded", so an empty block is never read as none.
 */
export function PrintAllergies({ state }: { state: AllergyState }) {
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
        <ul className={`list-disc ps-5 text-sm print:ps-[1.3em] ${sheetType.body}`}>
          {state.allergies.map((a) => (
            <li
              key={a.id}
              className={a.severity === "severe" ? "font-semibold" : undefined}
              data-print-allergy
            >
              {allergyText(a, words)}
            </li>
          ))}
        </ul>
      ) : (
        <p className={`text-sm font-semibold ${sheetType.body}`}>{allergySummary(state, words)}</p>
      )}
    </section>
  );
}

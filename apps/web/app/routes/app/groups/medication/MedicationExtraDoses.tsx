import { ExtraDoseWarning } from "~/components/medications";
import { useWords } from "~/lib/i18n/useWords";
import type { DueDoses } from "@caretook/data/schema";
import { asNeededCountText, extraDoseText, nextAllowedText, overMaxText } from "@caretook/data/schema";

/**
 * This medication's double doses, in the page's header: each of today's slots
 * given more than once ("Given twice: 8:00 and 8:20"), or an as-needed one
 * past its maximum in the last 24 hours, read from what's due (`useDueDoses`,
 * the same matching Today uses). An as-needed medication says its count ("2 of
 * 4 in the last 24 hours") and, while that is ahead, when the next dose is
 * allowed ("Next dose from 14:00"), as plain text, as Today's row does.
 * Everyone sees it; nothing when there's none.
 */
export function MedicationExtraDoses({
  medicationId,
  due,
  ready,
}: {
  medicationId: string;
  /** What's due in the group today, once `ready` (`useDueDoses`). */
  due: DueDoses;
  ready: boolean;
}) {
  const words = useWords();
  if (!ready) return null;
  const asNeeded = due.asNeeded.filter((a) => a.medication.id === medicationId);
  const texts = [
    ...due.slots
      .filter((s) => s.medication.id === medicationId)
      .map((s) => extraDoseText(s, due.timeZone, words)),
    ...asNeeded.map((a) => overMaxText(a, due.timeZone, words)),
  ].filter((t): t is string => !!t);
  const next = asNeeded.map((a) => nextAllowedText(a, due, words)).find((t) => !!t);
  if (!texts.length && !asNeeded.length) return null;
  return (
    <div className="mt-3 space-y-1" data-medication-extra-doses="">
      {texts.map((text) => (
        <ExtraDoseWarning key={text} text={text} />
      ))}
      {asNeeded.map((a) => (
        <p key={a.medication.id} className="text-muted text-sm" data-as-needed-count>
          {asNeededCountText(a, words)}
        </p>
      ))}
      {next && (
        <p className="text-muted text-sm" data-as-needed-next>
          {next}
        </p>
      )}
    </div>
  );
}

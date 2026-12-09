import { ExtraDoseWarning } from "~/components/medications";
import { useWords } from "~/lib/i18n/useWords";
import { useDueDoses } from "~/lib/medications/dueDoses.sync";
import { extraDoseText, nextAllowedText, overMaxText } from "@caretook/data/schema";

/**
 * Today's double doses of this medication, in the page's header: each slot
 * given more than once ("Given twice: 8:00 and 8:20"), or an as-needed day
 * past its maximum, read from what's due (`useDueDoses`, the same matching
 * Today uses). An as-needed medication still within its gap says when the
 * next dose is allowed, as plain text ("Next dose from 14:00"), as Today's
 * row does. Everyone sees it; nothing when there's none.
 */
export function MedicationExtraDoses({ groupId, medicationId }: { groupId: string; medicationId: string }) {
  const { due, ready } = useDueDoses(groupId);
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
  if (!texts.length && !next) return null;
  return (
    <div className="mt-3 space-y-1" data-medication-extra-doses="">
      {texts.map((text) => (
        <ExtraDoseWarning key={text} text={text} />
      ))}
      {next && (
        <p className="text-muted text-sm" data-as-needed-next>
          {next}
        </p>
      )}
    </div>
  );
}

import type { LiveEntry } from "./useLiveEntry";

import { entrySections } from "@caretook/data/i18n";
import { isLabResultsDetails, labFlagWord, labRange, labValue } from "@caretook/data/schema";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { EntrySection } from "./EntrySection";

/** A report's values, in its order; nothing without any. */
export function EntryLabResults({ entry }: { entry: Pick<LiveEntry["entry"], "details"> }) {
  const t = useText(entrySections);
  if (!isLabResultsDetails(entry.details)) return null;
  return (
    <EntrySection region="lab-results" title={t("labResults.title")} empty={false} defaultOpen>
      <LabResultList details={entry.details} />
    </EntrySection>
  );
}

/** Each value's name, value and flag word, with its printed range on a line of its own. */
export function LabResultList({ details }: { details: LiveEntry["entry"]["details"] }) {
  const words = useWords();
  if (!isLabResultsDetails(details)) return null;
  return (
    <ul className="space-y-1">
      {details.results.map((result) => {
        const flag = labFlagWord(result, words);
        const range = labRange(result, words);
        return (
          <li key={result.name} className="break-inside-avoid">
            <p className="flex flex-wrap gap-x-2">
              <span>{result.name}</span>
              <span className="font-medium">{labValue(result, words)}</span>
              {flag && <span className="font-semibold">{flag}</span>}
            </p>
            {range && <p className="text-muted text-sm">{range}</p>}
          </li>
        );
      })}
    </ul>
  );
}

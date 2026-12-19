import type { LiveEntry } from "./useLiveEntry";

import { entrySections } from "@caretook/data/i18n";
import { isLabResultsDetails, labFlagWord, labRange, labValue } from "@caretook/data/schema";
import { Link } from "react-router";
import { LINK } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { EntrySection } from "./EntrySection";

/** A report's values, in its order, each test linking to all its values; nothing without any. */
export function EntryLabResults({
  entry,
  groupId,
}: {
  entry: Pick<LiveEntry["entry"], "details">;
  groupId: string;
}) {
  const t = useText(entrySections);
  if (!isLabResultsDetails(entry.details)) return null;
  return (
    <EntrySection region="lab-results" title={t("labResults.title")} empty={false} defaultOpen>
      <LabResultList details={entry.details} groupId={groupId} />
    </EntrySection>
  );
}

/**
 * Each value's name, value and flag word, with its printed range on a line of
 * its own. With `groupId` the names link to the test's values (not on paper).
 */
export function LabResultList({
  details,
  groupId,
}: {
  details: LiveEntry["entry"]["details"];
  groupId?: string;
}) {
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
              <span>
                {groupId ? (
                  <Link to={appUrls.labHistory(groupId, result.name)} className={LINK}>
                    {result.name}
                  </Link>
                ) : (
                  result.name
                )}
              </span>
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

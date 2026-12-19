import type { LabResult } from "@caretook/data/schema";
import type { LiveEntry } from "./useLiveEntry";

import { common, entrySections } from "@caretook/data/i18n";
import { isLabResultsDetails, labFlagWord, labRange, labValue } from "@caretook/data/schema";
import { Pencil, Plus } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { Button, useLostFocus } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { EntrySection } from "./EntrySection";

// The sheet loads only when it opens.
const LabResultsSheet = lazy(() => import("./LabResultsSheet").then((m) => ({ default: m.LabResultsSheet })));

/**
 * A report's values, in its order, with Edit for whoever may change the
 * entry's fields; with no values they get "None" and Add on its right, as Files
 * does, and anyone else no section. Both open the sheet of every value, which
 * closes when the role that lets one write is lost.
 */
export function EntryLabResults({
  live,
}: {
  live: Pick<LiveEntry, "entry" | "canEditFields" | "commitResults" | "saveError">;
}) {
  const { entry, canEditFields } = live;
  const t = useText(entrySections);
  const kit = useText(common);
  const [editing, setEditing] = useState(false);
  if (editing && !canEditFields) setEditing(false);
  const results = isLabResultsDetails(entry.details) ? entry.details.results : NO_RESULTS;
  const any = results.length > 0;
  // The first value, or the last one gone, swaps away the button that opened the sheet:
  // focus goes to the section's first control instead.
  const [hadAny, setHadAny] = useState<boolean>();
  const section = useLostFocus(hadAny !== undefined && hadAny !== any);
  if (!any && !canEditFields) return null;
  const open = () => {
    setHadAny(any);
    setEditing(true);
  };
  return (
    <>
      <div ref={section}>
        <EntrySection
          region="lab-results"
          title={t("labResults.title")}
          empty={!any}
          showEmpty
          action={
            canEditFields && (
              <Button
                variant="ghost"
                size="sm"
                icon={Plus}
                aria-label={t("labResults.addResults")}
                onClick={open}
                data-edit-results=""
              >
                {t("labResults.add")}
              </Button>
            )
          }
          defaultOpen
        >
          <LabResultList details={entry.details} />
          {canEditFields && (
            <Button
              variant="outlined"
              size="sm"
              icon={Pencil}
              aria-label={t("labResults.editResults")}
              onClick={open}
              data-edit-results=""
            >
              {kit("actions.edit")}
            </Button>
          )}
        </EntrySection>
      </div>
      {editing && (
        <Suspense fallback={null}>
          <LabResultsSheet
            results={results}
            onSave={live.commitResults}
            saveError={live.saveError}
            onClose={() => setEditing(false)}
          />
        </Suspense>
      )}
    </>
  );
}

const NO_RESULTS: LabResult[] = [];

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

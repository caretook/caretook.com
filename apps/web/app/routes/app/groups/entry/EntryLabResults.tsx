import type { LabResult } from "@caretook/data/schema";
import type { LiveEntry } from "./useLiveEntry";

import { common, entrySections, scan } from "@caretook/data/i18n";
import { isLabResultsDetails } from "@caretook/data/schema";
import { Pencil, Plus } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { LabResultItem } from "~/components/entry";
import { ScanButton } from "~/components/scan";
import { Button, useLostFocus } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useFlag } from "~/lib/app-shell/flags";
import { useText } from "~/lib/i18n/useText";
import { EntrySection } from "./EntrySection";

// The sheet loads only when it opens.
const LabResultsSheet = lazy(() => import("./LabResultsSheet").then((m) => ({ default: m.LabResultsSheet })));
// So does the scan, with its readers.
const LabReportScan = lazy(() => import("./LabReportScan"));

/**
 * A report's values, in its order, each test linking to all its values, with
 * Edit for whoever may change the entry's fields; with no values they get
 * "None" and Add on its right, as Files does, and anyone else no section. Both
 * open the sheet of every value, which closes when the role that lets one
 * write is lost. The same people get Scan report under them: it reads a report
 * into values, checked before they are saved after the ones here.
 */
export function EntryLabResults({
  live,
  groupId,
}: {
  live: Pick<
    LiveEntry,
    "entry" | "canEditFields" | "commitResults" | "saveError" | "isNew" | "changeSchedule"
  >;
  groupId: string;
}) {
  const { entry, canEditFields } = live;
  const t = useText(entrySections);
  const kit = useText(common);
  const scanWords = useText(scan);
  const [editing, setEditing] = useState(false);
  const [scanning, setScanning] = useState(false);
  // Unready until it has been tried: off in production (docs/domain/feature-flags.md).
  const scanOn = useFlag("labScan");
  if (editing && !canEditFields) setEditing(false);
  if (scanning && !canEditFields) setScanning(false);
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
          <LabResultList details={entry.details} groupId={groupId} />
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
        {canEditFields && scanOn && (
          <ScanButton
            className="mt-2"
            paste={scanWords("labs.paste")}
            // On the website the button is named as the sheet it opens.
            pdf={scanWords("labs.sheet")}
            onClick={() => setScanning(true)}
          >
            {scanWords("labs.button")}
          </ScanButton>
        )}
      </div>
      {scanning && (
        <Suspense fallback={null}>
          <LabReportScan live={live} groupId={groupId} onDone={() => setScanning(false)} />
        </Suspense>
      )}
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

/**
 * Each value as the shared `LabResultItem`. With `groupId` the names link to
 * the test's values (not on paper).
 */
export function LabResultList({
  details,
  groupId,
}: {
  details: LiveEntry["entry"]["details"];
  groupId?: string;
}) {
  if (!isLabResultsDetails(details)) return null;
  return (
    <ul className="space-y-1">
      {details.results.map((result) => (
        <LabResultItem
          key={result.name}
          result={result}
          to={groupId ? appUrls.labHistory(groupId, result.name) : undefined}
        />
      ))}
    </ul>
  );
}

import type { LabResult } from "@caretook/data/schema";

import { labFlagWord, labRange, labSavedAs, labValue } from "@caretook/data/schema";
import { Link } from "react-router";
import { PaperText } from "~/components/print/PaperText";
import { sheetType } from "~/components/print/sheetType";
import { LINK } from "~/components/ui";
import { useWords } from "~/lib/i18n/useWords";

/**
 * One lab result in a list: the test's name, its value and flag word, with the
 * range the report prints on a line of its own. With `to` the name is a link.
 * With `day` it is one of a list of many tests, read down a narrow column: the
 * value is at the end of the name's line, the day it was taken at the end of the
 * range's. `data-*` go on the row.
 */
export function LabResultItem({
  result,
  to,
  day,
  ...data
}: {
  result: LabResult;
  to?: string;
  day?: string;
  [attr: `data-${string}`]: string | undefined;
}) {
  const words = useWords();
  const flag = labFlagWord(result, words);
  const name = (
    <span className="min-w-0" data-lab-part="name">
      {to ? (
        <Link to={to} className={LINK}>
          {result.name}
        </Link>
      ) : (
        result.name
      )}
    </span>
  );
  const reading = (
    <>
      <span className={`font-medium ${day ? "whitespace-nowrap" : ""}`} data-lab-part="value">
        {labValue(result, words)}
      </span>
      {flag && (
        <span className="font-semibold" data-lab-part="flag">
          {flag}
        </span>
      )}
    </>
  );
  if (!day)
    return (
      <li {...data} className="break-inside-avoid">
        <p className="flex flex-wrap gap-x-2">
          {name}
          {reading}
        </p>
        <LabResultNote result={result} />
      </li>
    );
  const range = labRange(result, words);
  return (
    <li {...data} className="border-base-300 break-inside-avoid border-b py-1 print:py-[1.3mm]">
      <p className="flex justify-between gap-x-3">
        {name}
        <span className="flex flex-wrap justify-end gap-x-1.5 text-end">{reading}</span>
      </p>
      <p className={`text-muted flex justify-between gap-x-3 text-sm ${sheetType.small}`}>
        <span data-range={range ? "" : undefined} data-lab-part={range ? "range" : undefined}>
          {range && <PaperText>{range}</PaperText>}
        </span>
        <span className="whitespace-nowrap" data-lab-part="day">
          {day}
        </span>
      </p>
    </li>
  );
}

/** The small line under a result: its range, then with `savedAs` the name it was saved under. None with neither. */
export function LabResultNote({ result, savedAs = false }: { result: LabResult; savedAs?: boolean }) {
  const words = useWords();
  const range = labRange(result, words);
  if (!range && !savedAs) return null;
  return (
    <span className="text-muted block text-sm">
      {range && (
        <span data-range="" data-lab-part="range">
          {range}
        </span>
      )}
      {range && savedAs && " · "}
      {savedAs && <span data-saved-as="">{labSavedAs(result, words)}</span>}
    </span>
  );
}

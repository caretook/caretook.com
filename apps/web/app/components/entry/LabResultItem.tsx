import type { LabResult } from "@caretook/data/schema";

import { labFlagWord, labRange, labValue } from "@caretook/data/schema";
import { Link } from "react-router";
import { LINK } from "~/components/ui";
import { useWords } from "~/lib/i18n/useWords";

/**
 * One lab result in a list: the test's name, its value and flag word, with the
 * range the report prints on a line of its own. With `to` the name is a link;
 * with `day`, when it was taken is at the end of the line. `data-*` go on the row.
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
  const range = labRange(result, words);
  return (
    <li {...data} className="break-inside-avoid">
      <p className="flex flex-wrap gap-x-2">
        <span data-lab-part="name">
          {to ? (
            <Link to={to} className={LINK}>
              {result.name}
            </Link>
          ) : (
            result.name
          )}
        </span>
        <span className="font-medium" data-lab-part="value">
          {labValue(result, words)}
        </span>
        {flag && (
          <span className="font-semibold" data-lab-part="flag">
            {flag}
          </span>
        )}
        {day && (
          <span className="text-muted ms-auto" data-lab-part="day">
            {day}
          </span>
        )}
      </p>
      {range && (
        <p className="text-muted text-sm" data-lab-part="range">
          {range}
        </p>
      )}
    </li>
  );
}

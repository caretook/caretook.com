import { scan as scanText } from "@caretook/data/i18n";
import { useText } from "~/lib/i18n/useText";
import { LINE } from "./reviewParts";
import { DoubtMark } from "./ScannedMark";

// What a scanned row would change in a record the group has already: the lines that say it, old → new, for one
// record's check (a refill's label) and for a list's row alike.

/**
 * One thing a row would change. `key` is the row's field it is read from: that field's "?" stands on it.
 * `id` tells two changes of one field apart (the directions, and the dose times that follow from them).
 * `text`: as shown ("2 → 5"); `heard`: the same in words for a screen reader.
 */
export type ReviewChange<Key extends string> = {
  id?: string;
  key: Key;
  label: string;
  text: string;
  heard: string;
  /** `text` in fewer words, for a row in a line; empty: another change says it. */
  brief?: string;
};

/** The changes in one line, each in its fewest words. */
export const changesInLine = (changes: readonly Pick<ReviewChange<string>, "brief" | "text">[]) =>
  changes.flatMap(({ brief, text }) => (brief ?? text) || []).join(" · ");

/** The changes, a line each: what it is called, then old → new, with the mark of doubt where its value has one. */
export function ChangeLines<Key extends string>({
  changes,
  unsure,
}: {
  changes: readonly ReviewChange<Key>[];
  /** The row's fields still in doubt. */
  unsure: readonly Key[];
}) {
  const t = useText(scanText);
  if (!changes.length) return null;
  return (
    <ul>
      {changes.map((change) => {
        const doubted = unsure.includes(change.key);
        return (
          <li
            key={change.id ?? change.key}
            className={`${LINE} items-start py-1`}
            data-scan-change={change.id ?? change.key}
          >
            <span className="text-muted wrap-anywhere">{change.label}</span>
            <span className="flex min-w-0 items-start gap-1">
              {doubted && <DoubtMark compact quiet />}
              <span aria-hidden="true" className="min-w-0 font-medium wrap-anywhere whitespace-pre-line">
                {change.text}
              </span>
              <span className="sr-only">
                {change.heard}
                {doubted ? `. ${t("review.inDoubt")}` : ""}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

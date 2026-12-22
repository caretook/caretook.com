import type { ReactNode } from "react";

import { Link } from "react-router";
import { Highlight, TEXT_CAP } from "~/components/ui";
import type { ParsedSearch, Snippet } from "@caretook/data/domain";
import { highlightRanges } from "@caretook/data/domain";
import { search as searchText } from "@caretook/data/i18n";
import { useText } from "~/lib/i18n/useText";

/** A link stretched over its row, so a tap anywhere opens the result, filled while pressed (the row is `relative isolate`). */
export const STRETCHED =
  "outline-none before:absolute before:inset-0 before:rounded-[inherit] active:before:bg-base-content/10 focus-visible:before:outline-2 focus-visible:before:-outline-offset-2 focus-visible:before:outline-primary";

export const ROW = "relative isolate flex items-start gap-3 px-3 py-2.5";

/**
 * A result's name, opening it: a link to its page or sheet, or, with
 * `onOpen` (the easy roles), a button opening its read-only sheet here.
 */
export function OpenName({
  to,
  state,
  onOpen,
  className,
  children,
}: {
  to: string;
  state?: unknown;
  onOpen?: () => void;
  className: string;
  children: ReactNode;
}) {
  if (onOpen)
    return (
      <button
        type="button"
        onClick={onOpen}
        className={`cursor-pointer text-left ${className}`}
        data-opens-sheet
      >
        {children}
      </button>
    );
  return (
    <Link to={to} state={state} className={className}>
      {children}
    </Link>
  );
}

/** `text` with the search's matches marked. */
export const Marked = ({ text, search }: { text: string; search: ParsedSearch }) => (
  <Highlight text={text} ranges={highlightRanges(text, search)} />
);

/** A line from the notes, around the match that's only there. */
export function NotesSnippet({ snippet }: { snippet: Snippet | null }) {
  const t = useText(searchText);
  if (!snippet) return null;
  return (
    <p className={`text-muted text-sm break-words ${TEXT_CAP}`} data-snippet>
      <span className="sr-only">{t("results.fromNotes")}</span>
      <Highlight text={snippet.text} ranges={snippet.ranges} />
    </p>
  );
}

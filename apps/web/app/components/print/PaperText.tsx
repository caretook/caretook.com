import { Fragment } from "react";
import { linedParts, wholeParts } from "~/lib/booklet/wholeText";

/**
 * Text whose dates, amounts and ranges stay whole at a printed line's end (`wholeParts`); on screen like any other.
 * Each is a block in its line: in a column too narrow for it, it wraps there and never runs out. `lined`: the text is
 * crossed out or underlined. A block there would print without the line, a dose crossed out as one to give, so each
 * part only doesn't wrap, a long range's ends and a long date's year apart (`linedParts`).
 */
export const PaperText = ({ children, lined = false }: { children: string; lined?: boolean }) =>
  lined
    ? linedParts(children).map(({ text, whole }, i) =>
        whole ? (
          <Fragment key={i}>
            {/* Two parts may touch ("10:30 AM–" and "11:15 AM"): the line may end between them. */}
            {i > 0 && <wbr />}
            <span className="print:whitespace-nowrap">{text}</span>
          </Fragment>
        ) : (
          text
        ),
      )
    : wholeParts(children).map(({ text, whole }, i) =>
        whole ? (
          <span key={i} className="print:inline-block">
            {text}
          </span>
        ) : (
          text
        ),
      );

import { wholeParts } from "~/lib/booklet/wholeText";

/**
 * Text whose dates, amounts and ranges stay whole at a printed line's end (`wholeParts`); on screen like any other.
 * Each is a block in its line: in a column too narrow for it, it wraps there and never runs out.
 */
export const PaperText = ({ children }: { children: string }) =>
  wholeParts(children).map(({ text, whole }, i) =>
    whole ? (
      <span key={i} className="print:inline-block">
        {text}
      </span>
    ) : (
      text
    ),
  );

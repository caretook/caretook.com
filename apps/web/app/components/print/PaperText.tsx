import { wholeParts } from "~/lib/booklet/wholeText";

/** The most letters kept whole in crossed-out or underlined text, which a narrow column must still hold. */
const MOST_LINED = 20;

/**
 * Text whose dates, amounts and ranges stay whole at a printed line's end (`wholeParts`); on screen like any other.
 * Each is a block in its line: in a column too narrow for it, it wraps there and never runs out. `lined`: the text is
 * crossed out or underlined. A block there would print without the line, a dose crossed out as one to give, so a short
 * part only doesn't wrap, and a longer one may.
 */
export const PaperText = ({ children, lined = false }: { children: string; lined?: boolean }) =>
  wholeParts(children).map(({ text, whole }, i) =>
    whole && !(lined && text.length > MOST_LINED) ? (
      <span key={i} className={lined ? "print:whitespace-nowrap" : "print:inline-block"}>
        {text}
      </span>
    ) : (
      text
    ),
  );

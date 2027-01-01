import type { PaperLists } from "./paperMedicines";
import type { ScanLine, ScanText } from "./scanText";

// A paper's lines as its medicines' readers know them, where a printer breaks a name or writes a dose its own way.
// What a row shows as printed is the paper's own line all the same (`asPrinted`).

/** How a chart writes what every reader here takes another way: the words, and what stands for them. */
const WRITTEN: readonly (readonly [RegExp, string])[] = [
  // "325 (65 Fe) mg": the salt's weight, with the iron in it between the number and its unit.
  [/(\d[\d.,]*)\s*\((\d[\d.,]*)\s*(?:mg\s*)?(Fe|iron|elemental)\)\s*(mg|mcg|g)\b/giu, "$1 $4 ($2 $3)"],
  [/(\d)\s*grams?\b/giu, "$1 g"],
  // "Nitrofurantoin Monohyd/M-Cryst": two crystals of one medicine, no second one.
  [/(\p{L}{4,})\s+Mono(?:hyd\w*)?\s*\/\s*M(?:acro)?-?\s?cryst\w*/giu, "$1"],
];
const WRAPS = /(\p{L}{3,})-\s*$/u;

export type ReadableText = { text: ScanText; asPrinted: (source: string) => string };

/** The paper with each of its lines so written, and the way back to the words it prints. */
export function readable(text: ScanText, lists: PaperLists): ReadableText {
  const lines: ScanLine[] = [];
  const changed: (readonly [now: string, printed: string])[] = [];
  const isName = (words: string) => !!lists.matchName(words)?.length;
  for (let at = 0; at < text.lines.length; at++) {
    const line = text.lines[at]!;
    const next = text.lines[at + 1];
    const printed = [line.text];
    let now = line.text;
    const [whole, half = ""] = WRAPS.exec(now) ?? [];
    const rest = /^\s*(\p{Ll}{3,})/u.exec(next?.text ?? "")?.[1];
    // A name broken over two lines: one word's two halves, or a medicine of two parts whose first is cut short.
    if (whole && rest && next) {
      const before = now.slice(0, -whole.length);
      const first = /(\p{L}{4,})\s+$/u.exec(before)?.[1];
      if (isName(half) && isName(rest)) now = `${before}${half}-${next.text.trim()}`;
      else if (isName(half + rest)) now = before + half + next.text.trim();
      else if (first && !isName(half) && isName(first) && isName(rest))
        now = `${before.trimEnd()}-${next.text.trim()}`;
      if (now !== line.text) {
        printed.push(next.text);
        at++;
      }
    }
    for (const [words, as] of WRITTEN) now = now.replace(words, as);
    if (now === line.text) {
      lines.push(line);
      continue;
    }
    lines.push({ ...line, text: now });
    changed.push([now.trim(), printed.map((one) => one.trim()).join("\n")]);
  }
  if (!changed.length) return { text, asPrinted: (source) => source };
  return {
    text: { ...text, lines },
    asPrinted: (source) =>
      changed.reduce((words, [now, printed]) => words.replaceAll(now, () => printed), source),
  };
}

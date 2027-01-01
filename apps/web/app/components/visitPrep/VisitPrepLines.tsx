import type { NoteSectionLine } from "@caretook/data/domain";

import { sheetType } from "~/components/print/sheetType";

// Visit prep's "Since your last visit" section as it reads: the heading,
// each subheading and its bullets. One display for the section wherever it
// shows before it goes into the notes (the visit prep sheet's preview, the
// booklet's visit notes sheet).

/** A number and its percent sign never part at a line's end. */
const PERCENT = /(?<=\d) (?=%)/g;
const percentsWhole = (text: string) => text.split(PERCENT).join("\u00a0");

/** The section's lines as they'll read in the notes, or a column's worth of them: the heading, subheadings and their bullets. */
export function VisitPrepLines({ lines }: { lines: readonly NoteSectionLine[] }) {
  const blocks: { key: number; line: NoteSectionLine | null; bullets: string[] }[] = [];
  for (const [i, line] of lines.entries()) {
    const last = blocks.at(-1);
    if (line.style === "bullet" && last) last.bullets.push(line.text);
    else if (line.style === "bullet") blocks.push({ key: i, line: null, bullets: [line.text] });
    else blocks.push({ key: i, line, bullets: [] });
  }
  return (
    <div className={`space-y-1.5 text-sm print:space-y-0 ${sheetType.body}`}>
      {blocks.map(({ key, line, bullets }) => (
        <div key={key} className="print:pb-[2mm]">
          {line === null ? null : line.style === "heading" ? (
            <p className={`font-semibold ${sheetType.group}`}>{line.text}</p>
          ) : line.style === "subheading" ? (
            <p className={`font-medium ${sheetType.group}`}>{line.text}</p>
          ) : (
            <p>{line.text}</p>
          )}
          {bullets.length > 0 && (
            <ul className="list-disc ps-5 print:ps-[1.3em]">
              {bullets.map((text, i) => (
                <li key={i} className="break-inside-avoid">
                  {percentsWhole(text)}
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}

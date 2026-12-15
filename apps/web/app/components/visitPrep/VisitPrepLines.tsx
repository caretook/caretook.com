import type { NoteSectionLine } from "@caretook/data/domain";

// Visit prep's "Since your last visit" section as it reads: the heading,
// each subheading and its bullets. One display for the section wherever it
// shows before it goes into the notes (the visit prep sheet's preview, the
// booklet's visit notes sheet).

/** The section's lines as they'll read in the notes: the heading, subheadings and their bullets. */
export function VisitPrepLines({ lines }: { lines: readonly NoteSectionLine[] }) {
  const blocks: { key: number; line: NoteSectionLine; bullets: string[] }[] = [];
  for (const [i, line] of lines.entries()) {
    const last = blocks.at(-1);
    if (line.style === "bullet" && last) last.bullets.push(line.text);
    else blocks.push({ key: i, line, bullets: [] });
  }
  return (
    <div className="space-y-1.5 text-sm">
      {blocks.map(({ key, line, bullets }) => (
        <div key={key}>
          {line.style === "heading" ? (
            <p className="font-semibold">{line.text}</p>
          ) : line.style === "subheading" ? (
            <p className="font-medium">{line.text}</p>
          ) : (
            <p>{line.text}</p>
          )}
          {bullets.length > 0 && (
            <ul className="list-disc ps-5">
              {bullets.map((text, i) => (
                <li key={i}>{text}</li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}

import type { ReactNode } from "react";
import type { FlowBand, FlowPart } from "~/lib/booklet/sheetFlow";
import type { TypeStep } from "~/lib/booklet/typeStep";

import { medicationPrint } from "@caretook/data/i18n";
import { Fragment } from "react";
import { againHeight, pageSheets } from "~/lib/booklet/sheetFlow";
import { useText } from "~/lib/i18n/useText";
import { ContinuedLine } from "./ContinuedLine";

// A landscape page's lists in columns: every sheet of paper an element, every column of it another, since an iPhone
// prints no CSS columns. `lib/booklet/sheetFlow.ts` says what stands where; on screen the parts follow one another.

export type FlowListBand = FlowBand & {
  key: string;
  /** The title's element, when the band's load has one; `again` where the band goes on. */
  heading?: (again: boolean) => ReactNode;
  /** One column's items, `from` to before `to`, the heading item `again` said again over them. */
  render: (from: number, to: number, again?: number) => ReactNode;
  /** Round each sheet's part of the band, its heading with it. */
  wrap?: (children: ReactNode) => ReactNode;
  /** What it is part of with the bands beside it that name the same: an element round them all, on each sheet. */
  outer?: { key: string; wrap: (children: ReactNode) => ReactNode };
  /** How its columns stand on screen; one under another unless set. */
  screen?: string;
};

/** Nothing to keep whole: the count did. An iPhone moves a kept item down in a nearly full sheet, and on to one more. */
const COUNTED = "print:[&_*]:break-inside-auto print:[&_*]:break-after-auto";
/** A heading said again: on screen only where the page's sides part it from what it goes on from. */
export const AGAIN = "not-print:in-data-[flow-sides=one]:hidden";

const COLUMNS = ["", "", "print:grid-cols-2", "print:grid-cols-3"];

type Placed = { band: FlowListBand; part: FlowPart };

/** A sheet's parts, those of one `outer` together. */
const outers = (bands: readonly FlowListBand[], parts: readonly FlowPart[]) => {
  const groups: { key: string; wrap?: (children: ReactNode) => ReactNode; parts: Placed[] }[] = [];
  for (const part of parts) {
    const band = bands[part.band];
    if (!band) continue;
    const key = band.outer?.key ?? band.key;
    const last = groups.at(-1);
    if (band.outer && last?.key === key) last.parts.push({ band, part });
    else groups.push({ key, wrap: band.outer?.wrap, parts: [{ band, part }] });
  }
  return groups;
};

function BandPart({ band, part, gap }: Placed & { gap: string }) {
  const children = (
    <>
      {band.heading?.(!part.first)}
      <div
        className={`${band.screen ?? gap} print:space-y-0 ${part.across > 1 ? `print:grid print:gap-x-[8mm] ${COLUMNS[part.across]}` : "print:block"}`}
      >
        {part.columns.map(({ from, to }, i) => (
          <div key={from} className="min-w-0">
            {band.render(from, to, i ? undefined : part.again)}
          </div>
        ))}
      </div>
    </>
  );
  return (
    <div className={`${band.wrap ? "" : "space-y-1 print:space-y-0"} ${band.running ? "" : COUNTED}`}>
      {band.wrap ? band.wrap(children) : children}
    </div>
  );
}

/** Bands one under another, as they stand on one sheet. */
const Parts = ({
  bands,
  parts,
  gap,
}: {
  bands: readonly FlowListBand[];
  parts: readonly FlowPart[];
  gap: string;
}) =>
  outers(bands, parts).map(({ key, wrap, parts }) => {
    const children = parts.map(({ part, band }) => (
      <BandPart key={band.key} band={band} part={part} gap={gap} />
    ));
    return wrap ? <Fragment key={key}>{wrap(children)}</Fragment> : children;
  });

/**
 * `sides` stand side by side on the first sheet (`template` their print columns), `foot` across it under them; each is
 * bands one under another. Every next sheet says which page goes on, and whose it is.
 */
export function SheetFlow({
  sides,
  foot = [],
  spill,
  step,
  top,
  title,
  whose,
  template = "",
  gap = "space-y-4",
  screens = [],
  beside,
}: {
  sides: readonly (readonly FlowListBand[])[];
  foot?: readonly FlowListBand[];
  /** What the other sides have too much of may stand under the last one. */
  spill?: boolean;
  step: TypeStep;
  /** The millimeters of the first sheet already used above. */
  top: number;
  /** The page's title and whose it is, over each next sheet. */
  title: string;
  whose: string;
  template?: string;
  /** Between the parts on screen. */
  gap?: string;
  /** How a side's own bands stand on screen, in `sides`' order; one under another unless set. */
  screens?: readonly string[];
  /** How the sides stand on screen; one under another unless set. */
  beside?: string;
}) {
  const t = useText(medicationPrint);
  const bands = [...sides.flat(), ...foot];
  const again = againHeight(`${t("list.continued", { title })} · ${whose}`, step);
  const sheets = pageSheets({ sides, foot, spill }, step, top, again);
  return (
    <div className={`${gap} print:space-y-0`} data-flow-sides={sides.length > 1 ? "more" : "one"}>
      {sheets.map((sheet, n) => (
        <div
          key={n}
          className={`${gap} print:space-y-0 ${n ? "print:break-before-page" : ""}`}
          data-flow-sheet={n + 1}
        >
          {n > 0 && <ContinuedLine title={title}>{whose}</ContinuedLine>}
          {sheet.sides.length > 0 && (
            <div
              className={`${beside ?? gap} print:space-y-0 ${template && `print:grid print:gap-x-[8mm] ${template}`}`}
            >
              {sheet.sides.map((parts, side) => (
                <div key={side} className={`min-w-0 ${screens[side] ?? gap} print:space-y-[3mm]`}>
                  <Parts bands={bands} parts={parts} gap={gap} />
                </div>
              ))}
            </div>
          )}
          {sheet.across.length > 0 && (
            <div className={`${gap} print:space-y-[3mm] ${n ? "" : "print:pt-[3mm]"}`}>
              <Parts bands={bands} parts={sheet.across} gap={gap} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

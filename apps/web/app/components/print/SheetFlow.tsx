import type { ReactNode } from "react";
import type { FlowBand, FlowPart } from "~/lib/booklet/sheetFlow";
import type { TypeStep } from "~/lib/booklet/typeStep";

import { Fragment } from "react";
import { flowSheets } from "~/lib/booklet/sheetFlow";

// A landscape page's lists in columns: every sheet of paper an element, every column of it another, since an iPhone
// prints no CSS columns. `lib/booklet/sheetFlow.ts` says what stands where; on screen the parts follow one another.

export type FlowListBand = FlowBand & {
  key: string;
  /** The title's element, when the band's load has one. */
  heading?: ReactNode;
  /** One column's items, `from` to before `to`. */
  render: (from: number, to: number) => ReactNode;
  /** Round each sheet's part of the band, its heading with it. */
  wrap?: (children: ReactNode) => ReactNode;
  /** What it is part of with the bands beside it that name the same: an element round them all, on each sheet. */
  outer?: { key: string; wrap: (children: ReactNode) => ReactNode };
  /** How its columns stand on screen; one under another unless set. */
  screen?: string;
};

/** Nothing to keep whole: the count did. An iPhone moves a kept item down in a nearly full sheet, and on to one more. */
const COUNTED = "print:[&_*]:break-inside-auto print:[&_*]:break-after-auto";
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
      {part.first && band.heading}
      <div
        className={`${band.screen ?? gap} print:space-y-0 ${band.columns > 1 ? `print:grid print:gap-x-[8mm] ${COLUMNS[band.columns]}` : "print:block"}`}
      >
        {part.columns.map(({ from, to }) => (
          <div key={from} className="min-w-0">
            {band.render(from, to)}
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

/** `sides` stand side by side on each sheet (`template` their print columns); each is bands one under another. */
export function SheetFlow({
  sides,
  step,
  top,
  template = "",
  gap = "space-y-4",
  screens = [],
  beside,
}: {
  sides: readonly (readonly FlowListBand[])[];
  step: TypeStep;
  /** The millimeters of the first sheet already used above. */
  top: number;
  template?: string;
  /** Between the parts on screen. */
  gap?: string;
  /** How a side's own bands stand on screen, in `sides`' order; one under another unless set. */
  screens?: readonly string[];
  /** How the sides stand on screen; one under another unless set. */
  beside?: string;
}) {
  const laid = sides.map((bands) => flowSheets(bands, step, top));
  const count = Math.max(1, ...laid.map((sheets) => sheets.length));
  return (
    <div className={`${gap} print:space-y-0`}>
      {Array.from({ length: count }, (_, n) => (
        <div key={n} className={n ? "print:break-before-page" : undefined} data-flow-sheet={n + 1}>
          <div
            className={`${beside ?? gap} print:space-y-0 ${template && `print:grid print:gap-x-[8mm] ${template}`}`}
          >
            {laid.map((sheets, side) => (
              <div key={side} className={`min-w-0 ${screens[side] ?? gap} print:space-y-[3mm]`}>
                {outers(sides[side] ?? [], sheets[n] ?? []).map(({ key, wrap, parts }) => {
                  const children = parts.map(({ part, band }) => (
                    <BandPart key={band.key} band={band} part={part} gap={gap} />
                  ));
                  return wrap ? <Fragment key={key}>{wrap(children)}</Fragment> : children;
                })}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

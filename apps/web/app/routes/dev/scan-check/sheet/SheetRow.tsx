import type { SheetBlock, SheetRect, SheetRow as Row, SheetSide } from "../../../../lib/booklet/sheetMap";
import type { CheckedBox } from "./sheetValues";

import { useState } from "react";
import { DoubtMark } from "~/components/scan";
import { Button } from "~/components/ui";
import { PagePart, placeIn } from "./PagePart";
import { SheetDigits } from "./SheetDigits";
import { fieldOf } from "./sheetReader";
import { digitShown, fieldBoxes, isInked } from "./sheetValues";

export const blockName = (block: SheetBlock) => (block === "handoff" ? "Shift handoff" : `Check-in ${block}`);

/** Pixels a unit of the page in the large row: two squares side by side are then a finger apart. */
const LARGE = 0.9;

/** Units of the page shown under a row. */
const FOOT = 20;

/** The reading drawn on the photo: a filled square outlined, a digit under its box, and a "?" on what is unsure. */
function Marks({ boxes, part, large }: { boxes: readonly CheckedBox[]; part: SheetRect; large?: boolean }) {
  return boxes.filter(isInked).map(({ id, kind, rect, value, unsure }) => (
    <span
      key={id}
      aria-hidden="true"
      data-sheet-mark={id}
      data-unsure={unsure ? "" : undefined}
      className={`pointer-events-none absolute ${kind === "square" && value === "filled" ? "outline-primary rounded-xs outline-2" : ""}`}
      style={placeIn(part, rect)}
    >
      {kind === "digit" && value !== null && value !== "empty" && (
        // On the photo's paper, which is light in either theme: a ground of its own.
        <span
          className={`bg-primary text-primary-content absolute top-full left-1/2 -translate-x-1/2 rounded-xs px-0.5 leading-none font-semibold ${large ? "text-base" : "text-[0.625rem]"}`}
        >
          {digitShown(value)}
        </span>
      )}
      {unsure && (
        <DoubtMark
          compact
          quiet
          className={`bg-base-100 absolute -end-1.5 -bottom-1.5 rounded-full ${large ? "size-5" : "size-3.5"}`}
        />
      )}
    </span>
  ));
}

/**
 * One strip of the page with the reading on it. A tap opens it large, where a tap on a square flips it and a tap
 * on a number opens the number keys.
 */
export function SheetRow({
  url,
  side,
  row,
  boxes,
  onValue,
}: {
  url: string;
  side: SheetSide;
  row: Row;
  /** This row's own. */
  boxes: readonly CheckedBox[];
  onValue: (box: CheckedBox, value: string) => void;
}) {
  // A little of the page under the row too: the digits read there stand under their boxes.
  const part = { ...row.rect, height: row.rect.height + FOOT };
  const [open, setOpen] = useState(false);
  const [lit, setLit] = useState<string | null>(null);
  const said = boxes
    .filter(isInked)
    .map(({ name, kind, value, unsure }) => {
      const what = kind === "square" && value === "filled" ? name : `${name} ${value ?? "not read"}`;
      return unsure ? `${what}, not sure` : what;
    })
    .join("; ");
  const name = `${blockName(row.block)}, ${row.name}`;
  if (!open)
    return (
      <button
        type="button"
        aria-label={`${name}: ${said || "nothing read"}. Open it large`}
        className="rounded-field border-base-300 relative block min-h-11 w-full cursor-zoom-in overflow-hidden border bg-white"
        // The narrow strips no larger than their neighbors' print.
        style={{ maxWidth: part.width < 250 ? "50%" : undefined }}
        onClick={() => setOpen(true)}
      >
        <PagePart url={url} side={side} part={part}>
          <Marks boxes={boxes} part={part} />
        </PagePart>
      </button>
    );
  const digits = boxes.filter(({ kind }) => kind === "digit");
  const inUse = digits.find(({ id }) => id === lit);
  const field = inUse ? fieldBoxes(boxes, inUse) : [];
  return (
    <section aria-label={name} className="rounded-box border-base-300 border flex flex-col gap-3 p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">{row.name}</h3>
        <Button variant="outlined" size="sm" onClick={() => (setOpen(false), setLit(null))}>
          Close
        </Button>
      </div>
      <p className="text-muted text-sm">Tap a square to change it, or a number to type it.</p>
      <div className="rounded-field border-base-300 overflow-x-auto border bg-white">
        <div className="relative" style={{ width: `max(100%, ${part.width * LARGE}px)` }}>
          <PagePart url={url} side={side} part={part}>
            <Marks boxes={boxes} part={part} large />
            {boxes
              .filter(({ kind }) => kind === "square")
              .map((box) => (
                <button
                  key={box.id}
                  type="button"
                  aria-label={box.name}
                  aria-pressed={box.value === "filled"}
                  className="absolute -m-1.5 box-content cursor-pointer p-1.5"
                  style={placeIn(part, box.rect)}
                  onClick={() => onValue(box, box.value === "filled" ? "empty" : "filled")}
                />
              ))}
            {digits.map((box) => (
              <button
                key={box.id}
                type="button"
                aria-label={`${box.name}: ${box.value ?? "not read"}`}
                className={`absolute cursor-pointer ${box.id === lit ? "outline-primary rounded-xs outline-3 outline-offset-1" : ""}`}
                style={placeIn(part, box.rect)}
                onClick={() => setLit(box.id)}
              />
            ))}
          </PagePart>
        </div>
      </div>
      {inUse && (
        <div data-sheet-field={fieldOf(inUse.id)}>
          <SheetDigits
            boxes={field}
            lit={inUse.id}
            onLit={setLit}
            onKey={(value) => {
              onValue(inUse, value);
              // Typed across, as the paper is written.
              const next = field[field.indexOf(inUse) + 1];
              if (next) setLit(next.id);
            }}
          />
        </div>
      )}
    </section>
  );
}

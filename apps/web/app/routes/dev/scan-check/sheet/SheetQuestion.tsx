import type { SheetRect, SheetSide } from "../../../../lib/booklet/sheetMap";
import type { CheckedBox } from "./sheetValues";

import { Undo2 } from "lucide-react";
import { Button } from "~/components/ui";
import { blockName } from "./SheetRow";
import { PagePart, placeIn } from "./PagePart";
import { SheetDigits } from "./SheetDigits";
import { fieldBoxes } from "./sheetValues";

/** What is shown of the page round some boxes: a square with the word printed by it, a number with its own boxes. */
function around(
  boxes: readonly CheckedBox[],
  room: { left: number; right: number; over: number; under: number },
) {
  const left = Math.min(...boxes.map(({ rect }) => rect.x)) - room.left;
  const top = Math.min(...boxes.map(({ rect }) => rect.y)) - room.over;
  const right = Math.max(...boxes.map(({ rect }) => rect.x + rect.width)) + room.right;
  const foot = Math.max(...boxes.map(({ rect }) => rect.y + rect.height)) + room.under;
  return { x: left, y: top, width: right - left, height: foot - top } satisfies SheetRect;
}

/** One box the app isn't sure of, its place cut large out of the photo, answered with one tap. */
export function SheetQuestion({
  url,
  side,
  boxes,
  asked,
  step,
  onAnswer,
  onUndo,
}: {
  url: string;
  side: SheetSide;
  boxes: readonly CheckedBox[];
  asked: CheckedBox;
  /** "3 of 7". */
  step: string;
  onAnswer: (value: string) => void;
  /** None: nothing was answered yet. */
  onUndo?: () => void;
}) {
  const square = asked.kind === "square";
  const field = square ? [asked] : fieldBoxes(boxes, asked);
  const part = around(
    field,
    square ? { left: 70, right: 150, over: 34, under: 22 } : { left: 14, right: 14, over: 14, under: 10 },
  );
  return (
    <section
      aria-labelledby="sheet-question"
      className="rounded-box border-base-300 border flex flex-col gap-3 p-4"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="sheet-question" className="font-semibold">
          {square ? "Is this square filled?" : "Which digit is this?"}
        </h2>
        <span className="text-muted shrink-0 text-sm">{step}</span>
      </div>
      <p className="text-muted text-sm">
        {blockName(asked.block)}, {asked.name}
      </p>
      <div className="rounded-field border-base-300 overflow-hidden border">
        <PagePart url={url} side={side} part={part}>
          <span
            aria-hidden="true"
            className="outline-primary absolute rounded-xs outline-3 outline-offset-2"
            style={placeIn(part, asked.rect)}
          />
        </PagePart>
      </div>
      {square ? (
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outlined" className="min-h-13" onClick={() => onAnswer("filled")}>
            Filled
          </Button>
          <Button variant="outlined" className="min-h-13" onClick={() => onAnswer("empty")}>
            Empty
          </Button>
        </div>
      ) : (
        <SheetDigits boxes={field} lit={asked.id} onKey={onAnswer} />
      )}
      {onUndo && (
        <Button variant="ghost" icon={Undo2} className="self-start" onClick={onUndo}>
          Undo the last answer
        </Button>
      )}
    </section>
  );
}

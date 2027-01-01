import type { SheetBlock, SheetSide } from "../../../../lib/booklet/sheetMap";
import type { BoxReading } from "./sheetReader";
import type { CheckedBox, SaidValues } from "./sheetValues";

import { useState } from "react";
import { PhotoFull } from "~/components/scan/PhotoFull";
import { Button, Message, Notice } from "~/components/ui";
import { SheetQuestion } from "./SheetQuestion";
import { blockName, SheetRow } from "./SheetRow";
import { checkedBoxes, emptyDate, isInked, withValue } from "./sheetValues";

/** More unsure than this, and another photo is likely quicker than answering. */
const MANY = 15;

/**
 * The check of one side: what the app isn't sure of, one question at a time, then every row of the sheet as the
 * photo shows it with the reading drawn on it, and Save, which is always there.
 */
export function SheetCheck({
  url,
  side,
  readings,
  said,
  saving,
  failed,
  notice,
  onSaid,
  onAgain,
  onThrow,
  onSave,
}: {
  /** The page laid flat, whole. */
  url: string;
  side: SheetSide;
  readings: readonly BoxReading[];
  said: SaidValues;
  saving: boolean;
  /** Why the last Save didn't go through. */
  failed: string | null;
  /** Something to know of this photo (the same side again). */
  notice?: string;
  onSaid: (said: SaidValues) => void;
  onAgain: () => void;
  onThrow: () => void;
  onSave: () => void;
}) {
  const boxes = checkedBoxes(side, readings, said);
  const doubtful = boxes.filter(({ reading }) => !reading.sure);
  const asked = doubtful.find(({ unsure }) => unsure);
  /** The questions answered here, the last one last: a row's own tap is taken back in the row. */
  const [answered, setAnswered] = useState<string[]>([]);
  const last = answered.filter((id) => id in said).at(-1);
  const [goOn, setGoOn] = useState(doubtful.length <= MANY);
  const [whole, setWhole] = useState(false);
  const set = (box: CheckedBox, value: string) => onSaid(withValue(said, box, value));
  const undo = () => {
    if (!last) return;
    const { [last]: _gone, ...rest } = said;
    setAnswered(answered.slice(0, answered.lastIndexOf(last)));
    onSaid(rest);
  };
  const blocks = [...new Set(side.rows.map(({ block }) => block))];
  return (
    <main className="bg-base-100 flex h-dvh flex-col">
      <div className="flex min-h-0 grow flex-col gap-4 overflow-y-auto px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-4">
        <h1 className="text-xl font-semibold">Check the {side.side}</h1>
        {notice && <Notice>{notice}</Notice>}
        {!goOn ? (
          <section className="rounded-box border-base-300 border flex flex-col gap-3 p-4">
            <h2 className="font-semibold">This photo is hard to read</h2>
            <p className="text-sm">{doubtful.length} boxes need a look. A sharper photo may need fewer.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outlined" disabled={saving} onClick={onAgain}>
                Take Photo again
              </Button>
              <Button variant="outlined" onClick={() => setGoOn(true)}>
                Go on with this one
              </Button>
            </div>
          </section>
        ) : asked ? (
          <SheetQuestion
            // Another question is another one: nothing of the last stays.
            key={asked.id}
            url={url}
            side={side}
            boxes={boxes}
            asked={asked}
            step={`${doubtful.filter(({ unsure }) => !unsure).length + 1} of ${doubtful.length}`}
            onAnswer={(value) => {
              setAnswered([...answered, asked.id]);
              set(asked, value);
            }}
            onUndo={last ? undo : undefined}
          />
        ) : (
          <div className="flex items-center justify-between gap-2">
            <p role="status" className="text-sm">
              {doubtful.length ? "All answered." : "Nothing to ask."} Look over the rows, then Save.
            </p>
            {last && (
              <Button variant="ghost" onClick={undo}>
                Undo
              </Button>
            )}
          </div>
        )}
        {blocks.map((block) => (
          <Block
            key={block}
            block={block}
            url={url}
            side={side}
            boxes={boxes.filter((box) => box.block === block)}
            onValue={set}
          />
        ))}
        <Button variant="outlined" className="self-start" onClick={() => setWhole(true)}>
          See the whole page
        </Button>
      </div>
      <div className="border-base-300 flex flex-col gap-2 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {failed && (
          <Notice tone="error">
            Couldn't save on this phone ({failed}). Nothing is lost: try Save again.
          </Notice>
        )}
        <div className="flex items-center justify-between gap-2">
          <Button variant="ghost" disabled={saving} onClick={onThrow}>
            Throw away
          </Button>
          <Button variant="primary" busy={saving} busyLabel="Saving…" onClick={onSave}>
            Save
          </Button>
        </div>
        <Message>{asked ? "What you leave unanswered is kept as not said." : null}</Message>
      </div>
      {whole && <PhotoFull url={url} alt="The whole page" close="Close" onClose={() => setWhole(false)} />}
    </main>
  );
}

/** A check-in's rows, or one line where nothing was read in any of them. */
function Block({
  block,
  url,
  side,
  boxes,
  onValue,
}: {
  block: SheetBlock;
  url: string;
  side: SheetSide;
  boxes: readonly CheckedBox[];
  onValue: (box: CheckedBox, value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const noDate = emptyDate(side, boxes, block);
  if (!open && !boxes.some(isInked))
    return (
      <Button variant="ghost" className="justify-between" expanded={false} onClick={() => setOpen(true)}>
        <span>{blockName(block)}</span>
        <span className="text-muted font-normal">Nothing read</span>
      </Button>
    );
  return (
    <section aria-label={blockName(block)} className="flex flex-col gap-2">
      <h2 className="font-semibold">{blockName(block)}</h2>
      {noDate === "missing" && (
        <Notice tone="warning">No date was read. The first row on each side needs one: check it here.</Notice>
      )}
      {noDate === "sameDay" && <p className="text-muted text-sm">No date: same day as the row above.</p>}
      {side.rows
        .filter((row) => row.block === block)
        .map((row) => (
          <SheetRow
            key={row.id}
            url={url}
            side={side}
            row={row}
            boxes={boxes.filter((box) => box.row === row.row)}
            onValue={onValue}
          />
        ))}
    </section>
  );
}

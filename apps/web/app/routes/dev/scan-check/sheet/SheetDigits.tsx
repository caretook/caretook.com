import type { CheckedBox } from "./sheetValues";

import { Button } from "~/components/ui";
import { digitShown } from "./sheetValues";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"];

/**
 * A number of the sheet, one cell a box as the paper has them, with number keys and one for an empty box. The one
 * control for a sheet's digits, in a question and in a row. Not the scan's `StripQuestion`: that asks for one value
 * in one text box, and here every printed box is kept, and scored, apart.
 */
export function SheetDigits({
  boxes,
  lit,
  onLit,
  onKey,
}: {
  /** The field's boxes, from the left. */
  boxes: readonly CheckedBox[];
  /** The box the keys fill, by id. */
  lit: string;
  /** Another cell was tapped. None: only the lit one is asked for. */
  onLit?: (id: string) => void;
  /** A digit, or `empty`. */
  onKey: (value: string) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex justify-center gap-2">
        {boxes.map(({ id, name, value, unsure }) => (
          <button
            key={id}
            type="button"
            aria-label={`${name}: ${value === null ? "not read" : value}`}
            aria-pressed={id === lit}
            disabled={!onLit}
            onClick={() => onLit?.(id)}
            className={`rounded-field text-base-content h-13 w-11 border-2 bg-(--color-field) text-2xl font-semibold tabular-nums ${id === lit ? "border-primary" : "border-base-300"}`}
          >
            {/* A digit nobody is sure of yet is only proposed. */}
            <span className={unsure ? "text-warning-ink" : ""}>{digitShown(value)}</span>
          </button>
        ))}
      </div>
      <div className="grid grid-cols-5 gap-2">
        {KEYS.map((key) => (
          <Button variant="outlined" key={key} className="min-h-12 px-0 text-xl" onClick={() => onKey(key)}>
            {key}
          </Button>
        ))}
        <Button variant="outlined" className="col-span-5 min-h-12" onClick={() => onKey("empty")}>
          Empty box
        </Button>
      </div>
    </div>
  );
}

import type { ReactNode } from "react";
import type { SheetRect, SheetSide } from "../../../../lib/booklet/sheetMap";

const percent = (share: number) => `${100 * share}%`;

/** Where a place of the page is in a part of it that is shown, for a mark laid over it. */
export const placeIn = (part: SheetRect, { x, y, width, height }: SheetRect) => ({
  left: percent((x - part.x) / part.width),
  top: percent((y - part.y) / part.height),
  width: percent(width / part.width),
  height: percent(height / part.height),
});

/** A part of the page laid flat (`url`: the whole of it), as wide as its frame, with what is laid over it. */
export function PagePart({
  url,
  side,
  part,
  children,
}: {
  url: string;
  side: SheetSide;
  part: SheetRect;
  children?: ReactNode;
}) {
  return (
    <span
      className="relative block w-full overflow-hidden"
      style={{ aspectRatio: `${part.width} / ${part.height}` }}
    >
      <img
        src={url}
        alt=""
        draggable={false}
        className="absolute max-w-none select-none"
        style={placeIn(part, { x: 0, y: 0, width: side.width, height: side.height })}
      />
      {children}
    </span>
  );
}

import type { ReactNode } from "react";

import { PhotoCaught } from "~/components/display-scan/PhotoHint";

/** The outline's corners: white, as a camera's guide draws them. */
const CORNERS = [
  "top-0 left-0 rounded-tl-[inherit] border-t-[3px] border-l-[3px]",
  "top-0 right-0 rounded-tr-[inherit] border-t-[3px] border-r-[3px]",
  "bottom-0 left-0 rounded-bl-[inherit] border-b-[3px] border-l-[3px]",
  "right-0 bottom-0 rounded-br-[inherit] border-r-[3px] border-b-[3px]",
];

export type OutlineSize = "small" | "page";

/**
 * The outline's two sizes, held here once. Whoever cuts a picture by the outline measures the one drawn
 * (`data-scan-outline`): its size follows the room the picture has, so no number stands in for it.
 */
const SIZES: Record<OutlineSize, string> = {
  // In the room's own units, both ways, so the corners can glide from one to the other. Never taller than a
  // short phone's picture has room for over its band.
  small: "h-[43cqw] max-h-[80cqh] w-[43cqw] rounded-2xl",
  page: "h-[95cqh] max-h-[95cqh] w-[66cqw] rounded-lg",
};

/**
 * Where to hold what is scanned in the camera's picture: one outline for everything. `small`, a square, to fill
 * with a bottle's label or a device's screen, not the whole thing: bottles are tall, wide and short, and a label
 * in it is as large on each (the user, 2026-12-28), still far enough back for the phone's camera to focus. `page`: nearly the whole picture, for a list or a report,
 * which a photo reads; the corners glide out to it, the only thing that moves them. It teaches a distance and
 * cuts nothing: what stands outside it is read all the same. White corners, the outside dimmed. It takes the
 * room a column leaves it (the picture above the band at its foot), so the band never covers its corners.
 */
/** The dotted corners of where the outline will go for a list: fainter than the real ones, which stay still. */
const DOTTED = [
  "top-0 left-0 rounded-tl-[inherit] border-t-2 border-l-2",
  "top-0 right-0 rounded-tr-[inherit] border-t-2 border-r-2",
  "bottom-0 left-0 rounded-bl-[inherit] border-b-2 border-l-2",
  "right-0 bottom-0 rounded-br-[inherit] border-r-2 border-b-2",
];

export function ScanOutline({
  size = "small",
  ahead = false,
  caught = 0,
  children,
}: {
  size?: OutlineSize;
  /**
   * The example of a list shows: dotted corners stand where the outline will go once a list is seen, a sheet
   * just inside them, drawn here since only the outline knows its sizes. The real corners never move for it.
   */
  ahead?: boolean;
  /** Rises as such an example starts: it ends caught, as a photo does. */
  caught?: number;
  children?: ReactNode;
}) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none relative min-h-0 w-full grow overflow-hidden [container-type:size]"
    >
      <div
        data-scan-outline={size}
        // The list's own drawing in the turn is the one above (it keeps its turn: only unseen).
        className={`[&_[data-scan-turn]:has([data-scan-example=list])]:invisible @container-[size] absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 shadow-[0_0_0_100vmax_rgb(0_0_0/0.33)] motion-safe:transition-all motion-safe:duration-300 ${SIZES[size]}`}
      >
        {CORNERS.map((corner) => (
          <span
            key={corner}
            className={`absolute size-8 border-white drop-shadow-[0_0_2px_rgb(0_0_0/0.6)] ${corner}`}
          />
        ))}
        {/* What is drawn inside it (the example drawings), in the outline's own size. */}
        {children}
      </div>
      {/* Over the dimmed outside, so its rows show there at their own strength. */}
      <div
        data-scan-ahead={ahead ? "" : undefined}
        className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-white transition-opacity duration-500 ${SIZES.page} ${ahead ? "opacity-100" : "opacity-0"}`}
      >
        {DOTTED.map((corner) => (
          <span
            key={corner}
            className={`absolute size-7 border-dashed border-white opacity-80 drop-shadow-[0_0_2px_rgb(0_0_0/0.6)] ${corner}`}
          />
        ))}
        {/* The sheet: a see-through page with its rows, every line the same (no word, no value). */}
        <div className="absolute inset-3 flex flex-col justify-evenly rounded-sm border-2 border-current bg-black/25 px-[9%] py-[8%]">
          {[70, 100, 100, 100, 100, 100, 60].map((width, at) => (
            <span
              key={at}
              className="h-0 border-t-2 border-current/90 shadow-[0_0_2px_rgb(0_0_0/0.6)]"
              style={{ width: `${width}%` }}
            />
          ))}
        </div>
        {caught > 0 && <PhotoCaught key={caught} />}
      </div>
    </div>
  );
}

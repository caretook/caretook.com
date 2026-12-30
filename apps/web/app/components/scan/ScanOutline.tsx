import type { CSSProperties, ReactNode } from "react";

import { DRAWN } from "~/components/display-scan/exampleDrawings";
import { PhotoCaught } from "~/components/display-scan/PhotoHint";

/** The outline's corners: white, as a camera's guide draws them. */
const CORNERS = [
  "top-0 left-0 rounded-tl-[inherit] border-t-[3px] border-l-[3px]",
  "top-0 right-0 rounded-tr-[inherit] border-t-[3px] border-r-[3px]",
  "bottom-0 left-0 rounded-bl-[inherit] border-b-[3px] border-l-[3px]",
  "right-0 bottom-0 rounded-br-[inherit] border-r-[3px] border-b-[3px]",
];

/** The picture outside is dimmed, the inside clear. */
const DIMMED = "shadow-[0_0_0_100vmax_rgb(0_0_0/0.33)]";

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

/** The middle of what is seen: the room under the notch. */
const MIDDLE = "top-[calc(50%+env(safe-area-inset-top)/2)]";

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
  ahead = 0,
  children,
}: {
  size?: OutlineSize;
  /**
   * The example of a list shows (`useExampleNow`: a number, another each time, 0 for none): dotted corners stand
   * where the outline will go once a list is seen, a sheet that fills them, drawn here since only the outline
   * knows its sizes. For as long, the clear part of the picture is the page's: over white paper the small one stood
   * on the sheet as a bright square, like a flash. The real outline comes back as the sheet goes, and never moves.
   */
  ahead?: number;
  children?: ReactNode;
}) {
  const lasts = { "--for": `${DRAWN.list.shows}s` } as CSSProperties;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none relative min-h-0 w-full grow overflow-hidden pt-[env(safe-area-inset-top)] [container-type:size]"
    >
      <div
        data-scan-outline={size}
        // The list's own drawing in the turn is the one above (it keeps its turn: only unseen).
        className={`[&_[data-scan-turn]:has([data-scan-example=list])]:invisible @container-[size] absolute left-1/2 -translate-x-1/2 -translate-y-1/2 ${MIDDLE} motion-safe:transition-all motion-safe:duration-300 ${SIZES[size]}`}
      >
        <span
          key={ahead}
          data-scan-away={ahead ? "" : undefined}
          className={`absolute inset-0 rounded-[inherit] ${DIMMED}`}
          style={lasts}
        >
          {CORNERS.map((corner) => (
            <span
              key={corner}
              className={`absolute size-8 border-white drop-shadow-[0_0_2px_rgb(0_0_0/0.6)] ${corner}`}
            />
          ))}
        </span>
        {/* What is drawn inside it (the example drawings), in the outline's own size. */}
        {children}
      </div>
      {ahead > 0 && (
        <div
          key={ahead}
          data-scan-ahead=""
          className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 ${MIDDLE} text-white ${DIMMED} ${SIZES.page}`}
          style={lasts}
        >
          {DOTTED.map((corner) => (
            <span
              key={corner}
              className={`absolute size-7 border-dashed border-white opacity-80 drop-shadow-[0_0_2px_rgb(0_0_0/0.6)] ${corner}`}
            />
          ))}
          {/* The sheet: its rows, every line the same (no word, no value), on a ground that shows them on white paper. */}
          <div className="absolute inset-0 flex flex-col justify-evenly rounded-[inherit] bg-black/25 px-[13%] py-[11%]">
            {[70, 100, 100, 100, 100, 100, 60].map((width, at) => (
              <span
                key={at}
                className="h-0 border-t-2 border-current/90 shadow-[0_0_2px_rgb(0_0_0/0.6)]"
                style={{ width: `${width}%` }}
              />
            ))}
          </div>
          <PhotoCaught />
        </div>
      )}
    </div>
  );
}

/** The outline's corners: white, as a camera's guide draws them. */
const CORNERS = [
  "top-0 left-0 rounded-tl-[inherit] border-t-[3px] border-l-[3px]",
  "top-0 right-0 rounded-tr-[inherit] border-t-[3px] border-r-[3px]",
  "bottom-0 left-0 rounded-bl-[inherit] border-b-[3px] border-l-[3px]",
  "right-0 bottom-0 rounded-br-[inherit] border-r-[3px] border-b-[3px]",
];

/**
 * The outline's two sizes, as parts of the camera's picture: `width` of its width, `height` of its height
 * (`small` is a square on its width, so it has none). Whoever cuts a picture by the outline reads them here.
 */
export const OUTLINES = {
  small: { width: 0.43 },
  page: { width: 0.66, height: 0.95 },
} as const;
export type OutlineSize = keyof typeof OUTLINES;

const SIZES: Record<OutlineSize, string> = {
  // In the picture's own units, both ways, so the corners can glide from one to the other. Never taller than a
  // short phone's picture has room for over its band.
  small: "h-[43cqw] max-h-[80cqh] w-[43cqw] rounded-2xl",
  page: "h-[95cqh] max-h-[95cqh] w-[66cqw] rounded-lg",
};

/**
 * Where to hold what is scanned in the camera's picture: one outline for everything. `small`, a square, so a
 * tall thing and a wide thing both fit: filling it means holding the thing back, where the phone's camera can
 * focus and all of it shows (the user: "our outline should make that clear. The bottle should be pretty
 * small"). On the user's own scans a label's words stood about a third of the picture's width where its fields
 * came out right, and over half of it where none did. `page`: nearly the whole picture, for a list or a report,
 * which a photo reads; the corners glide out to it, the only thing that moves them. It teaches a distance and
 * cuts nothing: what stands outside it is read all the same. White corners, the outside dimmed. It takes the
 * room a column leaves it (the picture above the band at its foot), so the band never covers its corners.
 */
export function ScanOutline({ size = "small" }: { size?: OutlineSize }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none relative min-h-0 w-full grow overflow-hidden [container-type:size]"
    >
      <div
        data-scan-outline={size}
        className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 shadow-[0_0_0_100vmax_rgb(0_0_0/0.33)] motion-safe:transition-all motion-safe:duration-300 ${SIZES[size]}`}
      >
        {CORNERS.map((corner) => (
          <span
            key={corner}
            className={`absolute size-8 border-white drop-shadow-[0_0_2px_rgb(0_0_0/0.6)] ${corner}`}
          />
        ))}
      </div>
    </div>
  );
}

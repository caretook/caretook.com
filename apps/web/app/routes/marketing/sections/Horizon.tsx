/**
 * The Blue Ridge from the founders’ story, the house on it with its windows lit: app.css's `horizon`,
 * the drawing the start-up screen and the share card have too. Every page shows the whole of it, never cut
 * off or faded (the user's word); a phone may zoom in, on the house's end.
 * In flow so even a long translation or a wrapped button clears the skyline.
 */
export function Horizon() {
  return (
    <div
      aria-hidden="true"
      className="horizon pointer-events-none h-[23.8vw] max-sm:bg-size-[195%_auto] sm:h-[12.2vw] print:hidden"
    />
  );
}

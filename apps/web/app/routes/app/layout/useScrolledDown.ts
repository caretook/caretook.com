import { useEffect, useState } from "react";
import { APP_HEADER } from "~/lib/app-shell/appHeader";

/**
 * Whether the window has scrolled more than `past` pixels down: what turns the
 * /app header compact. A passive scroll listener reads `scrollY` at most once
 * a frame, and the state changes only when the answer does.
 */
export function useScrolledDown(past: number = APP_HEADER.compactPast) {
  const [down, setDown] = useState(false);
  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      setDown(window.scrollY > past);
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(read);
    };
    // A restored scroll position counts from the first render.
    read();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [past]);
  return down;
}

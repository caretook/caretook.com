import { useEffect, useLayoutEffect, useRef } from "react";
import { NavigationType, useLocation, useNavigationType } from "react-router";

/**
 * The motion of every in-page link on the site (the group links, a legal
 * page's contents): choosing one on the page it points into scrolls there
 * smoothly, at once under "reduce motion". From another page, on a load and
 * on Back or Forward nothing is animated.
 *
 * `ScrollRestoration` (root) does the scroll, with no option for how, so the
 * document's `scroll-behavior` is set for that one call only: this layout
 * effect runs before its (it comes later in the tree), and the effect after
 * it. Nothing is left on the document for a saved position or `/app`.
 *
 * A link's target that can take focus (`tabIndex={-1}`) gets it, so the next
 * Tab goes on from there. `#waitlist` opens the waitlist dialog instead
 * (`WaitlistDialog`), and nothing under it scrolls.
 */
export function useHashMotion() {
  const location = useLocation();
  const type = useNavigationType();
  const last = useRef<typeof location>(null);

  useLayoutEffect(() => {
    const from = last.current;
    last.current = location;
    if (!from || from === location) return;
    if (type === NavigationType.Pop || !location.hash || from.pathname !== location.pathname) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    document.documentElement.style.scrollBehavior = "smooth";
  }, [location, type]);

  useEffect(() => {
    document.documentElement.style.removeProperty("scroll-behavior");
    if (type === NavigationType.Pop || !location.hash) return;
    document.getElementById(location.hash.slice(1))?.focus({ preventScroll: true });
  }, [location, type]);
}

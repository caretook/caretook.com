// Where the visible area sits inside the layout viewport: how much of the page
// the on-screen keyboard covers lifts the toasts above it, and the centred
// sheet keeps to the whole visible area.

import { useEffect, useState } from "react";

/** How far the visible area sits inside the layout viewport, from its top and from its bottom. */
export type ViewportInsets = { top: number; bottom: number };

/** The insets as they stand (`useViewportInsets` says what they are). */
export function viewportInsets(): ViewportInsets {
  const viewport = window.visualViewport;
  if (!viewport || viewport.scale > 1.01) return { top: 0, bottom: 0 };
  const top = Math.max(0, Math.round(viewport.offsetTop));
  const layoutHeight =
    top > 0 ? Math.max(window.innerHeight, document.documentElement.clientHeight) : window.innerHeight;
  const covered = layoutHeight - viewport.height - viewport.offsetTop;
  return { top, bottom: Math.max(0, Math.round(covered)) };
}

/**
 * Where the visual viewport (what is on screen) sits inside the layout
 * viewport that `position: fixed` places against: `top` is how far it is
 * scrolled down (`visualViewport.offsetTop`), `bottom` how much of the layout
 * viewport the on-screen keyboard covers below it. iOS and Android browsers
 * overlay the keyboard; a web view that resizes for it, such as Capacitor's,
 * gives 0. Both are 0 while zoomed in, where the visual viewport is small for
 * another reason.
 *
 * Something fixed that must stay on screen with the keyboard up needs both.
 * The installed app on iOS (display-mode standalone) doesn't only overlay the
 * keyboard: it also scrolls the visual viewport down inside the layout one
 * (an `offsetTop` of a few hundred pixels), so the visible area starts that
 * far below the layout's top. Bounding a fixed element by the bottom inset
 * alone leaves it counting from the layout's top, and a centred one rides up
 * past the screen's top, under the status bar; Safari in a tab keeps
 * `offsetTop` at 0, which hid this.
 *
 * The iPhone app scrolls it too, and there `innerHeight` can shrink by the same
 * amount (when focus did the scrolling) while the layout viewport keeps its
 * height (`clientHeight`), so once scrolled the larger of the two is the
 * layout's. A touch's `clientY` and
 * `getBoundingClientRect` count from the visible area there, not the layout's
 * top: they can't tell whether `offsetTop` is right (it is).
 */
export function useViewportInsets(): ViewportInsets {
  const [insets, setInsets] = useState<ViewportInsets>({ top: 0, bottom: 0 });
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => {
      const { top, bottom } = viewportInsets();
      setInsets((was) => (was.top === top && was.bottom === bottom ? was : { top, bottom }));
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, []);
  return insets;
}

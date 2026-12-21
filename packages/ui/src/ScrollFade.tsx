import type { ReactNode } from "react";

import { ChevronDown, ChevronUp } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { Button } from "./Button";
import { HIT_AREA } from "./styles";

/** A faded strip at its tallest (`TOP` and `BOTTOM`'s 2.5rem): a step keeps both in view. */
const FADE_PX = 40;
/** Less than this is rounding, not content to scroll to. */
const SLACK_PX = 1;

const FADE =
  "[mask-image:linear-gradient(to_bottom,transparent_calc(var(--fade-top)/2),black_var(--fade-top),black_calc(100%-var(--fade-bottom)),transparent_calc(100%-var(--fade-bottom)/2))]";
const TOP = { true: "[--fade-top:min(2.5rem,35%)]", false: "[--fade-top:0rem]" };
const BOTTOM = { true: "[--fade-bottom:min(2.5rem,35%)]", false: "[--fade-bottom:0rem]" };

/**
 * A region that scrolls inside itself and shows it, for phones, whose
 * scrollbars hide: an edge with more past it fades out under a chevron (up at
 * the top, down at the bottom). Neither when all of it shows. A press on a
 * chevron scrolls that way by what shows, less the faded strips. They are for
 * pointers only, an extra to scrolling: they never take focus (one goes at its
 * end, and would lose it) and are hidden from screen readers.
 *
 * Put it in a `flex flex-col` box that limits the height; the box's border
 * and background stay whole. `className` (padding) goes on the content.
 */
export function ScrollFade({ className, children }: { className?: string; children: ReactNode }) {
  const [above, setAbove] = useState(false);
  const [below, setBelow] = useState(false);
  const measure = useCallback((el: HTMLElement) => {
    setAbove(el.scrollTop > SLACK_PX);
    setBelow(el.scrollHeight - el.clientHeight - el.scrollTop > SLACK_PX);
  }, []);
  const region = useRef<HTMLDivElement>(null);
  const scroller = useCallback(
    (el: HTMLDivElement | null) => {
      region.current = el;
      if (!el) return;
      measure(el);
      const observer = new ResizeObserver(() => measure(el));
      observer.observe(el);
      if (el.firstElementChild) observer.observe(el.firstElementChild);
      return () => observer.disconnect();
    },
    [measure],
  );
  const step = (way: 1 | -1) => {
    const el = region.current;
    if (!el) return;
    el.scrollBy({
      top: way * Math.max(el.clientHeight - 2 * FADE_PX, FADE_PX),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  };
  return (
    <div className="relative flex min-h-0 flex-col overflow-hidden rounded-[inherit]">
      <div
        ref={scroller}
        data-scroll-fade=""
        className={`min-h-0 overflow-y-auto ${above || below ? `${FADE} ${TOP[`${above}`]} ${BOTTOM[`${below}`]}` : ""}`}
        onScroll={(e) => measure(e.currentTarget)}
      >
        <div className={className}>{children}</div>
      </div>
      {above && <StepButton way="up" onPress={() => step(-1)} />}
      {below && <StepButton way="down" onPress={() => step(1)} />}
    </div>
  );
}

const STEP = {
  up: { icon: ChevronUp, edge: "top-0" },
  down: { icon: ChevronDown, edge: "bottom-0" },
};

/** A full-width ghost button along the edge. Its wider hit area is cut off at the region's own edge. */
function StepButton({ way, onPress }: { way: "up" | "down"; onPress: () => void }) {
  const { icon: Icon, edge } = STEP[way];
  return (
    <div className={`absolute inset-x-0 ${edge}`}>
      <Button
        variant="ghost"
        size="sm"
        block
        tabIndex={-1}
        aria-hidden="true"
        data-scroll-more={way}
        className={HIT_AREA}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onPress}
      >
        <Icon className="size-4" />
      </Button>
    </div>
  );
}

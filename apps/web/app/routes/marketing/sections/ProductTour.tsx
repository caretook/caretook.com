import type { KeyboardEvent, ReactNode } from "react";

import { useEffect, useRef } from "react";
import { screenshotFrame } from "../site/screenshots";
import { CONTAINER } from "./look";
import { Screenshot } from "./PageSections";
import type { TourView } from "./types";
import { useAddressedView, useTrack } from "./useTrack";

/**
 * A look inside the app: a heading, switches and one swipeable track of
 * pictures, every view in the first HTML. The switches, the keyboard, a swipe
 * and the address all move the track (`useTrack`); what's pressed and
 * described follows it.
 *
 * Up to 900 px each view's text slides with its picture; wider, the text has
 * its own column, announced politely as it changes, and the pictures move
 * inside theirs. A single view has no switches, and its text stands where the
 * intro would.
 */
export function ProductTour({
  id,
  heading,
  intro,
  views,
  footer,
  layout,
  flip = false,
  anchors = false,
  eager = false,
}: {
  id: string;
  heading: string;
  intro?: string;
  views: TourView[];
  /** What closes the tour: under the text, or under the pictures up to 900 px. */
  footer?: ReactNode;
  layout: keyof typeof LOOKS;
  /** The pictures on the left, on a cream band. */
  flip?: boolean;
  /** Draw a link target per view (its `id` and `alsoAt`), and open the view the address names. */
  anchors?: boolean;
  /** Load the first picture at once. */
  eager?: boolean;
}) {
  const look = LOOKS[layout];
  const { track, shown, readTrack, show } = useTrack(views.length);
  useAddressedView(views, anchors, (index) => show(index, "instant"));
  const headingId = `${id}-heading`;
  const trackId = `${id}-views`;
  const single = views.length === 1 ? views[0] : undefined;
  const lead = single ? single.body.join(" ") : intro;
  const current = single ? undefined : views[shown];
  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className={`relative ${look.offset} ${flip ? "bg-(--cream)" : ""}`}
    >
      {anchors &&
        views
          .flatMap((view) => [view.id, ...(view.alsoAt ?? [])])
          .map((target) => <span key={target} id={target} className={`absolute top-0 ${look.offset}`} />)}
      <div className={`${CONTAINER} ${GRID} ${look.grid} ${flip ? PICTURES_LEFT : PICTURES_RIGHT}`}>
        <h2 id={headingId} className={`row-start-2 ${look.heading}`}>
          {heading}
        </h2>
        {single && <ViewHeading view={single} />}
        {lead && <p className={LEAD}>{lead}</p>}
        {current && (
          <>
            <Switches
              views={views}
              shown={shown}
              show={show}
              labelledBy={headingId}
              controls={trackId}
              look={look}
            />
            <div aria-live="polite" className={`row-start-5 max-[900px]:hidden ${look.description}`}>
              <ViewText key={current.id} view={current} />
            </div>
          </>
        )}
        <div
          ref={track}
          id={trackId}
          data-track
          // Its keyboard is the switches'. Without this a browser makes it a nameless stop of its own.
          tabIndex={-1}
          onScroll={readTrack}
          className={`${TRACK} ${look.track} ${flip ? "min-[901px]:bg-(--wash)" : GLOW_WIDE}`}
        >
          {views.map((view, i) => (
            <div
              key={view.id}
              data-view={view.id}
              aria-hidden={i !== shown}
              className={`${PANEL} ${look.panel}`}
            >
              {!single && (
                <>
                  <ViewHeading view={view} />
                  <ViewText view={view} className={`min-[901px]:hidden ${look.panelText}`} />
                </>
              )}
              <ViewPicture view={view} eager={eager && i === 0} look={look} />
            </div>
          ))}
        </div>
        {footer && <div className="row-start-6 justify-self-start">{footer}</div>}
      </div>
    </section>
  );
}

/** A view's own heading, for screen readers and links to it. */
function ViewHeading({ view }: { view: TourView }) {
  return view.heading ? (
    <h3 id={`${view.id}-heading`} className="sr-only">
      {view.heading}
    </h3>
  ) : null;
}

function ViewText({ view, className }: { view: TourView; className?: string }) {
  return (
    <div className={className}>
      {view.body.map((text) => (
        <p key={text} className="not-first:mt-[0.6rem]">
          {text}
        </p>
      ))}
    </div>
  );
}

/** A phone picture is sized to the screen's height; a desktop one takes the column. */
function ViewPicture({ view, eager, look }: { view: TourView; eager: boolean; look: Look }) {
  if (!view.image) return null;
  const wide = screenshotFrame(view.image.name) === "desktop";
  return (
    <div className={`${SAMPLE} ${wide ? "px-2" : "min-[901px]:px-5"}`}>
      <Screenshot image={view.image} eager={eager} expanded className={wide ? "w-full" : look.picture} />
    </div>
  );
}

/** The view a key asks for from the one at `index`: the arrows go round the ends. */
const KEYS: Record<string, (index: number, count: number) => number> = {
  ArrowRight: (index, count) => (index + 1) % count,
  ArrowLeft: (index, count) => (index - 1 + count) % count,
  Home: () => 0,
  End: (_, count) => count - 1,
};

function Switches({
  views,
  shown,
  show,
  labelledBy,
  controls,
  look,
}: {
  views: TourView[];
  shown: number;
  show: (index: number) => void;
  labelledBy: string;
  controls: string;
  look: Look;
}) {
  const row = useRef<HTMLDivElement>(null);
  // Where the row scrolls sideways, the pressed switch stays in sight, in the middle when it can be.
  useEffect(() => {
    const el = row.current;
    const pressed = el?.children[shown];
    if (!el || !pressed || el.scrollWidth <= el.clientWidth) return;
    const [at, from] = [pressed.getBoundingClientRect(), el.getBoundingClientRect()];
    el.scrollLeft += at.left - from.left + (at.width - from.width) / 2;
  }, [shown]);

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const next = KEYS[event.key]?.(index, views.length);
    if (next === undefined) return;
    event.preventDefault();
    row.current?.querySelectorAll("button")[next]?.focus({ preventScroll: true });
    show(next);
  };

  return (
    <div ref={row} role="group" aria-labelledby={labelledBy} className={`${SWITCHES} ${look.switches}`}>
      {views.map((view, i) => (
        <button
          key={view.id}
          type="button"
          aria-pressed={i === shown}
          aria-controls={controls}
          onClick={() => show(i)}
          onKeyDown={(event) => onKeyDown(event, i)}
          className={`${SWITCH} ${look.switch}`}
        >
          {view.label}
        </button>
      ))}
    </div>
  );
}

// The rows from 901 px: the text's, centred between two that give way, with the track beside them all.
const GRID = "min-[901px]:grid min-[901px]:grid-cols-2";
const PICTURES_RIGHT = "min-[901px]:*:col-start-1 min-[901px]:[&>[data-track]]:col-start-2";
const PICTURES_LEFT = "min-[901px]:*:col-start-2 min-[901px]:[&>[data-track]]:col-start-1";

const LEAD =
  "row-start-3 text-pretty max-[900px]:mt-[0.6rem] max-[900px]:text-[1.06rem]/[1.45] min-[901px]:mt-[0.8rem] min-[901px]:text-[1.26rem]/[1.45]";

const SWITCHES = "row-start-4 flex items-stretch border-b border-(--line)";
const SWITCH =
  "relative min-h-11 cursor-pointer py-[0.65rem] font-[550] whitespace-nowrap text-base-content/75 hover:text-primary-ink focus-visible:-outline-offset-2 aria-pressed:text-primary-ink aria-pressed:after:absolute aria-pressed:after:inset-x-0 aria-pressed:after:h-[3px] aria-pressed:after:rounded-sm aria-pressed:after:bg-primary aria-pressed:after:content-['']";

const TRACK =
  "row-span-full flex min-w-0 snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none] motion-safe:scroll-smooth min-[901px]:rounded-[2rem]";
const GLOW_WIDE = "min-[901px]:bg-linear-135 min-[901px]:from-(--wash) min-[901px]:to-(--cream)";
const PANEL =
  "relative min-w-0 flex-[0_0_100%] snap-start max-[900px]:flex max-[900px]:flex-col max-[900px]:px-px";
const SAMPLE =
  "w-full max-[900px]:rounded-[1.4rem] max-[900px]:bg-linear-135 max-[900px]:from-(--wash) max-[900px]:to-(--cream) max-[900px]:py-[0.8rem] min-[901px]:py-5";

type Look = Record<
  | "offset"
  | "grid"
  | "heading"
  | "switches"
  | "switch"
  | "description"
  | "track"
  | "panel"
  | "panelText"
  | "picture",
  string
>;

/** What differs between home's one tour and the Features page's run of them. */
const LOOKS = {
  home: {
    offset: "scroll-mt-16",
    grid: "max-[900px]:py-7 min-[901px]:grid-rows-[1fr_auto_auto_auto_minmax(12rem,auto)_1fr] min-[901px]:gap-x-12 min-[901px]:py-12",
    heading:
      "leading-[1.12] font-[650] tracking-[-0.04em] max-[900px]:text-[clamp(1.45rem,6.5vw,1.85rem)] min-[901px]:text-[clamp(1.75rem,3vw,2.5rem)]",
    switches:
      "justify-between max-[900px]:mt-[0.4rem] max-[900px]:gap-1 max-[370px]:gap-[0.1rem] min-[901px]:mt-4 min-[901px]:gap-[clamp(0.7rem,1.9vw,1.8rem)]",
    switch:
      "aria-pressed:after:-bottom-px max-[900px]:text-[clamp(0.78rem,3.75vw,1.03rem)] max-[900px]:tracking-[-0.025em] max-[370px]:tracking-[-0.035em] min-[901px]:min-h-12 min-[901px]:px-[0.1rem] min-[901px]:text-[clamp(0.94rem,1.5vw,1.1rem)]",
    description:
      "max-w-[32ch] self-center text-[clamp(1.25rem,1.8vw,1.6rem)] leading-normal tracking-[-0.025em] text-pretty",
    track: "",
    panel: "max-[900px]:gap-3 max-[900px]:pt-4 max-[900px]:pb-2",
    panelText: "min-h-[4.2em] text-base/[1.35] text-pretty",
    picture:
      "max-[900px]:w-[min(96%,clamp(180px,calc((100svh-260px)/2),325px))] min-[901px]:w-[min(100%,max(255px,32svh),345px)]",
  },
  features: {
    offset: "max-[900px]:scroll-mt-[65px] min-[901px]:scroll-mt-32",
    grid: "max-[900px]:py-8 min-[901px]:grid-rows-[1fr_auto_auto_auto_auto_1fr] min-[901px]:gap-x-[clamp(2rem,5vw,5rem)] min-[901px]:py-12",
    heading: "text-[clamp(2rem,3.3vw,2.9rem)] leading-[1.1] font-[650] tracking-[-0.045em]",
    switches:
      "gap-4 max-[900px]:mt-3 max-[900px]:overflow-x-auto max-[900px]:[scrollbar-width:none] min-[901px]:mt-[1.3rem] min-[901px]:flex-wrap",
    switch:
      "max-[900px]:text-[0.93rem] max-[900px]:tracking-[-0.025em] max-[900px]:aria-pressed:after:bottom-0 min-[901px]:px-[0.1rem] min-[901px]:text-[0.98rem] min-[901px]:aria-pressed:after:-bottom-px",
    description: "mt-[1.7rem] text-[1.06rem]/[1.6] text-base-content/82",
    track: "min-[901px]:self-center",
    panel: "max-[900px]:gap-4 max-[900px]:pt-[1.1rem] min-[901px]:grid min-[901px]:content-center",
    panelText: "text-base/[1.45] text-base-content/82",
    picture:
      "max-[900px]:w-[clamp(220px,30svh,320px)] max-[900px]:max-w-full min-[901px]:w-[min(100%,max(265px,32svh),345px)]",
  },
} satisfies Record<string, Look>;

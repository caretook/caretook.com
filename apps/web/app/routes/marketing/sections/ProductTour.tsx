import type { Language } from "@caretook/data/language";
import type { CSSProperties, KeyboardEvent, ReactNode, RefObject } from "react";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect } from "react";

import { HIT_AREA } from "~/components/ui/styles";
import { TAB_UNDERLINE, useTabSlide } from "~/components/ui/tabLook";
import { Button } from "~/components/ui/plain";

import { FRAME_WORDS } from "../layout/frameWords";
import { useSiteLanguage } from "../site/language";
import { screenshotFrame } from "../site/screenshots";
import { CONTAINER } from "./look";
import { Screenshot } from "./PageSections";
import type { TourView } from "./types";
import { useAddressedView, usePicturePlace, useRowInSight, useTrack } from "./useTrack";

/**
 * A look inside the app: a heading, switches and one swipeable track of
 * pictures, every view in the first HTML. The switches, the keyboard, the round
 * buttons beside the picture, a swipe and the address all move the track
 * (`useTrack`); what's pressed and described follows it. The buttons and
 * swipes go round the ends, over a copy of the last view before the first and
 * of the first after the last, drawn once the script runs and hidden from
 * everything but the eye.
 *
 * Up to 900 px each view's text slides with its picture, and an unseen live
 * region says the view's name as it changes; wider, the text has its own
 * column, announced politely as it changes, and the pictures move inside
 * theirs. A single view has no switches or round buttons, and its text
 * stands where the intro would.
 */
export function ProductTour({
  id,
  heading,
  intro,
  views,
  footer,
  layout,
  flip = false,
  picturesLeft = flip,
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
  /** The pictures on the left, the band as it is. */
  picturesLeft?: boolean;
  /** Draw a link target per view (its `id` and `alsoAt`), and open the view the address names. */
  anchors?: boolean;
  /** Load the first picture at once. */
  eager?: boolean;
}) {
  const look = LOOKS[layout];
  const { track, shown, show, step, copies, events } = useTrack(views.length);
  useAddressedView(views, anchors, (index) => show(index, "instant"));
  const headingId = `${id}-heading`;
  const trackId = `${id}-views`;
  const single = views.length === 1 ? views[0] : undefined;
  const lead = single ? single.body.join(" ") : intro;
  const current = single ? undefined : views[shown];
  /** A view again, at the end of the track where it comes round. */
  const copy = (at: "before" | "after", view: TourView | undefined) =>
    copies &&
    view && (
      <div key={at} data-copy aria-hidden inert className={`${PANEL} ${look.panel}`}>
        <ViewText view={view} className={`min-[901px]:hidden ${look.panelText}`} />
        <ViewPicture view={view} eager={false} look={look} beside />
      </div>
    );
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
      <div className={`${CONTAINER} ${GRID} ${look.grid} ${picturesLeft ? PICTURES_LEFT : PICTURES_RIGHT}`}>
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
            <div aria-live="polite" className={`row-start-5 max-[901px]:hidden ${look.description}`}>
              <ViewText key={current.id} view={current} />
            </div>
            {/* Only the view's name: its text is in its panel, and here too would be read twice. */}
            <div aria-live="polite" className="sr-only min-[901px]:hidden">
              {current.label}
            </div>
          </>
        )}
        <div data-pictures className={`relative row-span-full grid min-w-0 grid-cols-1 ${look.pictures}`}>
          <div
            ref={track}
            id={trackId}
            data-track
            // Its keyboard is the switches'. Without this a browser makes it a nameless stop of its own.
            tabIndex={-1}
            {...events}
            className={`${TRACK} ${flip ? "min-[901px]:bg-(--wash)" : GLOW_WIDE}`}
          >
            {copy("before", views.at(-1))}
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
                <ViewPicture view={view} eager={eager && i === 0} look={look} beside={!single} />
              </div>
            ))}
            {copy("after", views[0])}
          </div>
          {!single && (
            <Steps track={track} shown={shown} step={step} labelledBy={headingId} controls={trackId} />
          )}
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

/**
 * A phone picture is sized to the screen's height, a pair by its own width; a
 * desktop one takes the column. With `beside` (round buttons stand beside it) each frame leaves 2 rem
 * each side for them, at every width.
 */
function ViewPicture({
  view,
  eager,
  look,
  beside,
}: {
  view: TourView;
  eager: boolean;
  look: Look;
  beside: boolean;
}) {
  if (!view.image) return null;
  const frame = screenshotFrame(view.image.name);
  const wide = frame === "desktop";
  const width = { desktop: "w-full", pair: PAIR_WIDTH, phone: look.picture }[frame];
  return (
    <div className={`${SAMPLE} ${beside ? "px-8" : wide ? "px-2" : "min-[901px]:px-5"}`}>
      <Screenshot image={view.image} eager={eager} className={width} />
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

/**
 * Marks a row whose switches are wider than it (`data-overflows`): only that one fades at its edge. It measures the
 * switches, not the row's scroll width, which the room the mark adds would change.
 */
function useMarksOverflow(row: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const mark = () => {
      const [first, last] = [el.firstElementChild, el.lastElementChild];
      if (!first || !last) return;
      const width = last.getBoundingClientRect().right - first.getBoundingClientRect().left;
      el.toggleAttribute("data-overflows", width > el.clientWidth + 1);
    };
    const observer = new ResizeObserver(mark);
    observer.observe(el);
    for (const child of el.children) observer.observe(child);
    return () => observer.disconnect();
  }, [row]);
}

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
  const language = useSiteLanguage();
  const row = useRowInSight<HTMLDivElement>(shown);
  useMarksOverflow(row);
  // The app's tabs' slide: the underline moves from the switch that was pressed.
  useTabSlide(row, shown, `tour:${controls}`);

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
          className={`${SWITCH} ${look.switch} ${look.switchText[language]}`}
        >
          {view.label}
          {i === shown && (
            <span
              aria-hidden="true"
              data-tab-pill
              className={`${TAB_UNDERLINE} bg-primary ${look.underline}`}
            />
          )}
        </button>
      ))}
    </div>
  );
}

/**
 * Back and Next: one pair for the tour, so focus stays on a button as the
 * views change. They keep nothing of their own: each asks the track to move a
 * view on or back, round the ends, so both always work. Unseen until the
 * picture's place is known.
 */
function Steps({
  track,
  shown,
  step,
  labelledBy,
  controls,
}: {
  track: RefObject<HTMLElement | null>;
  shown: number;
  step: (by: 1 | -1) => void;
  labelledBy: string;
  controls: string;
}) {
  const words = FRAME_WORDS[useSiteLanguage()].sections;
  const place = usePicturePlace(track, shown);
  const button = (label: string, icon: typeof ChevronLeft, by: 1 | -1) => (
    <Button
      shape="round"
      variant="outlined"
      icon={icon}
      label={label}
      controls={controls}
      onClick={() => step(by)}
      className={`${HIT_AREA} ${STEP}`}
    />
  );
  return (
    <div
      role="group"
      aria-labelledby={labelledBy}
      className={`${STEPS} ${place ? "" : "invisible"}`}
      style={place && ({ top: place.middle, "--edge": `${place.edge}px` } as CSSProperties)}
    >
      {button(words.previousPicture, ChevronLeft, -1)}
      {button(words.nextPicture, ChevronRight, 1)}
    </div>
  );
}

// The rows from 901 px: the text's, centred between two that give way, with the track beside them all.
const GRID = "min-[901px]:grid min-[901px]:grid-cols-2";
const PICTURES_RIGHT = "min-[901px]:*:col-start-1 min-[901px]:[&>[data-pictures]]:col-start-2";
const PICTURES_LEFT = "min-[901px]:*:col-start-2 min-[901px]:[&>[data-pictures]]:col-start-1";

const LEAD =
  "row-start-3 text-pretty max-[901px]:mt-[0.6rem] max-[901px]:text-[1.06rem]/[1.45] min-[901px]:mt-[0.8rem] min-[901px]:text-[1.26rem]/[1.45]";

const SWITCHES = "row-start-4 flex items-stretch border-b border-(--line)";
const SWITCH =
  "relative min-h-11 cursor-pointer py-[0.65rem] font-[550] whitespace-nowrap text-base-content/75 hover:text-primary-ink focus-visible:-outline-offset-2 aria-pressed:text-primary-ink motion-safe:transition-colors motion-safe:duration-(--motion-fast) motion-safe:ease-(--motion-ease)";

const TRACK =
  "flex min-w-0 snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none] motion-safe:scroll-smooth min-[901px]:rounded-[2rem]";
const GLOW_WIDE = "min-[901px]:bg-linear-135 min-[901px]:from-(--wash) min-[901px]:to-(--cream)";
/**
 * The line the round buttons stand on, with no height, so a swipe between them
 * is the track's. Each stands beside the shown picture, never over it: the
 * 36 px button ends 8 px before the picture and its 44 px target 4 px before
 * it (the pictures leave 2 rem each side). The target reaches at most 1 rem
 * out of the track, so on a phone it still starts inside the page.
 */
const STEPS =
  "absolute inset-x-[max(-0.75rem,calc(var(--edge)-2.75rem))] flex h-0 items-center justify-between";
// 36 px drawn in a 44 px target. The frame gives `main`'s buttons another height, corner and shadow.
const STEP = "size-9! min-h-0! rounded-full! shadow-md!";
/** A pair's width: the column's, up to a size its small print still reads at. */
const PAIR_WIDTH =
  "max-[901px]:w-[clamp(240px,38svh,360px)] max-[901px]:max-w-full min-[901px]:w-[min(100%,max(300px,40svh),400px)]";
const PANEL =
  "relative min-w-0 flex-[0_0_100%] snap-start max-[901px]:flex max-[901px]:flex-col max-[901px]:px-px";
const SAMPLE =
  "w-full max-[901px]:rounded-[1.4rem] max-[901px]:bg-linear-135 max-[901px]:from-(--wash) max-[901px]:to-(--cream) max-[901px]:py-[0.8rem] min-[901px]:py-5";

type Look = Record<
  | "offset"
  | "grid"
  | "heading"
  | "switches"
  | "switch"
  | "underline"
  | "description"
  | "pictures"
  | "panel"
  | "panelText"
  | "picture",
  string
> & {
  /** The switches' text size, by language: Spanish's labels are longer. */
  switchText: Record<Language, string>;
};

const FEATURES_SWITCH_TEXT = "max-[901px]:text-[0.93rem] min-[901px]:text-[0.98rem]";

/** What differs between home's one tour and the Features page's run of them. */
const LOOKS = {
  home: {
    offset: "scroll-mt-16",
    grid: "max-[901px]:py-7 min-[901px]:grid-rows-[1fr_auto_auto_auto_minmax(12rem,auto)_1fr] min-[901px]:gap-x-12 min-[901px]:py-12",
    heading:
      "leading-[1.12] font-[650] tracking-[-0.04em] max-[901px]:text-[clamp(1.45rem,6.5vw,1.85rem)] min-[901px]:text-[clamp(1.75rem,3vw,2.5rem)]",
    switches:
      "justify-between max-[901px]:mt-[0.4rem] max-[901px]:gap-1 max-[901px]:overflow-x-auto max-[901px]:[scrollbar-width:none] max-[370px]:gap-[0.1rem] min-[901px]:mt-4 min-[901px]:gap-2",
    switch:
      "max-[901px]:tracking-[-0.025em] max-[370px]:tracking-[-0.035em] min-[901px]:min-h-12 min-[901px]:px-[0.1rem]",
    // Sized so the five switches share one row from 320 px.
    switchText: {
      en: "max-[901px]:text-[clamp(0.78rem,3.75vw,1.03rem)] min-[901px]:text-[clamp(0.94rem,1.5vw,1.1rem)]",
      es: "max-[901px]:text-[clamp(0.72rem,3.4vw,1.03rem)] min-[901px]:text-[clamp(0.86rem,1.35vw,1.1rem)]",
    },
    underline: "max-[901px]:bottom-0 min-[901px]:-bottom-px",
    description:
      "max-w-[32ch] self-center text-[clamp(1.25rem,1.8vw,1.6rem)] leading-normal tracking-[-0.025em] text-pretty",
    pictures: "",
    panel: "max-[901px]:gap-3 max-[901px]:pt-4 max-[901px]:pb-2",
    panelText: "min-h-[4.2em] text-base/[1.35] text-pretty",
    picture:
      "max-[901px]:w-[min(100%,clamp(180px,calc((100svh-260px)/2),325px))] min-[901px]:w-[min(100%,max(255px,32svh),345px)]",
  },
  features: {
    offset: "max-[901px]:scroll-mt-[65px] min-[901px]:scroll-mt-32",
    grid: "max-[901px]:py-8 min-[901px]:grid-rows-[1fr_auto_auto_auto_auto_1fr] min-[901px]:gap-x-[clamp(2rem,5vw,5rem)] min-[901px]:py-12",
    heading: "text-[clamp(2rem,3.3vw,2.9rem)] leading-[1.1] font-[650] tracking-[-0.045em] text-balance",
    // A row too long for the phone fades at its right edge; the room after its last switch keeps that one clear.
    switches:
      "gap-4 max-[901px]:mt-3 max-[901px]:overflow-x-auto max-[901px]:data-overflows:pr-8 max-[901px]:data-overflows:[mask-image:linear-gradient(to_left,transparent,black_2rem)] max-[901px]:[scrollbar-width:none] min-[901px]:mt-[1.3rem] min-[901px]:flex-wrap",
    switch: "max-[901px]:tracking-[-0.025em] min-[901px]:px-[0.1rem]",
    switchText: { en: FEATURES_SWITCH_TEXT, es: FEATURES_SWITCH_TEXT },
    underline: "max-[901px]:bottom-0 min-[901px]:-bottom-px",
    description: "mt-[1.7rem] text-[1.06rem]/[1.6] text-base-content/82",
    pictures: "min-[901px]:self-center",
    panel: "max-[901px]:gap-4 max-[901px]:pt-[1.1rem] min-[901px]:grid min-[901px]:content-center",
    panelText: "text-base/[1.45] text-base-content/82",
    picture:
      "max-[901px]:w-[clamp(220px,30svh,320px)] max-[901px]:max-w-full min-[901px]:w-[min(100%,max(265px,32svh),345px)]",
  },
} satisfies Record<string, Look>;

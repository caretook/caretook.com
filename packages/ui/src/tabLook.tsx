import type { LucideIcon } from "lucide-react";
import type { FocusEvent, MouseEvent, RefObject } from "react";
import type { KitWords } from "./kit";

import { CircleAlert, CircleQuestionMark } from "lucide-react";
import { useEffect, useLayoutEffect } from "react";

import { PRESS_BG } from "./buttonClass";

// The one tabs look, shared by `TabNav` (page tabs: links in a nav) and
// `FormTabs` (form tabs: a tablist whose panels switch in place). Only the
// behaviour differs; the bar, the tabs, the current tab's underline, the icon,
// the count and the markers are drawn here. It is the homepage's tour switches'
// look (`ProductTour`, B-2401): text on a hairline, the current tab underlined.

/**
 * The bar: a row of tabs on a 1px hairline (an inset shadow, so the current
 * tab's underline, drawn inside the bar, covers it). On phones the tabs share
 * the width equally (an 8px gap), a label too long for its share widening its
 * tab; from `sm` they sit left-aligned 1.75rem
 * apart. When the tabs don't fit it scrolls sideways (the page doesn't).
 */
export const TAB_BAR =
  "relative flex w-full max-w-full gap-2 overflow-x-auto sm:gap-7 shadow-[inset_0_-1px_0_color-mix(in_oklab,var(--color-base-content)_11%,transparent)] [scrollbar-width:none]";

/**
 * One tab: 44px tall, its label centred: an equal share of the bar on phones,
 * from `sm` as wide as its label and 4px each side. Weight 550.
 * The others are base-content at 75% and darken on hover; the current one is
 * primary's ink on every page (a section's accent stays on its title chip).
 * Pressed, a tab fills (`PRESS_BG`) and darkens at once; by `active:`, not
 * `data-pressed`, which stays until the tab loses focus.
 * The focus ring, keyboard focus only (`pressWithoutFocus`, `pressedTab`), is
 * drawn inside the tab, where the bar's clip can't hide it, with the field radius.
 */
export function tabClass(current: boolean) {
  return `relative flex min-h-11 shrink-0 grow basis-0 items-center justify-center gap-1.5 rounded-field px-1 text-[0.95rem] font-[550] whitespace-nowrap data-pressed:focus-visible:outline-none! motion-safe:transition-colors motion-safe:duration-(--motion-fast) motion-safe:ease-(--motion-ease) focus-visible:-outline-offset-2! sm:grow-0 sm:basis-auto ${PRESS_BG} ${
    current ? "text-primary-ink" : "text-base-content/75 hover:text-base-content active:text-base-content"
  }`;
}

/**
 * A tab's `onMouseDown`: a press with the main button doesn't move focus to
 * the tab. A tab focused by a tap would keep focus after it, and the next key
 * press anywhere (an arrow to scroll, a lone Shift) makes it `:focus-visible`,
 * drawing the ring nobody asked for. Keyboard focus is untouched.
 */
export function pressWithoutFocus(event: MouseEvent) {
  if (event.button === 0) event.preventDefault();
}

/**
 * A form tab's handlers: a tap still focuses the tab, but it draws no ring
 * until the tab loses focus (`data-pressed`, read by `tabClass`). Form tabs
 * can't use `pressWithoutFocus`: the field focused on the old panel must
 * blur (committing its change) and focus must stay in the form (a sheet's
 * Escape reaches it), not drop to the page as the panel hides.
 */
export const pressedTab = {
  onMouseDown(event: MouseEvent<HTMLElement>) {
    if (event.button === 0) event.currentTarget.dataset.pressed = "";
  },
  onBlur(event: FocusEvent<HTMLElement>) {
    delete event.currentTarget.dataset.pressed;
  },
};

/**
 * The underline's shape, without its colour or its place on the foot: 3px,
 * its tab's full width, scaled from its left edge as it slides. In forced
 * colours (where a background is overridden) a 3px Highlight border. Shared
 * with the homepage's tour switches (`ProductTour`), which use `useTabSlide`.
 */
export const TAB_UNDERLINE =
  "absolute inset-x-0 h-[3px] origin-left rounded-sm forced-colors:border-t-[3px] forced-colors:border-[Highlight]";

/**
 * The current tab's underline: along its foot, over the bar's hairline, in
 * primary. It is a child of the tab, so it scrolls and resizes
 * with it and is in the server's page; `useTabBar` starts its slide
 * (`[data-tab-pill]` in theme.css).
 */
function TabPill() {
  return <span aria-hidden="true" data-tab-pill className={`${TAB_UNDERLINE} bottom-0 bg-primary`} />;
}

/** What a tab shows besides its label. */
export type TabParts = {
  label: string;
  /** An icon before the label (decorative: hidden from the accessible name). */
  icon?: LucideIcon;
  /** A count after the label, a small badge, read as part of the name ("List, 12"). */
  count?: number;
  /** Form tabs: a dot saying the tab's fields hold something (read as "filled in"). */
  hasContent?: boolean;
  /** Form tabs: a "?" in place of that dot, for a field on the tab that wants checking (read as "check it"). */
  check?: boolean;
  /** Form tabs: an alert icon saying a field on the tab has an error (read as "has an error"). */
  error?: boolean;
};

/**
 * The tab's accessible name when it shows more than its label ("List, 12",
 * "Details, filled in, has an error"), the markers in the kit's `words`, else
 * undefined (the label names it).
 */
export function tabName(
  { label, count, hasContent, check, error }: TabParts,
  words: Pick<KitWords, "tabFilled" | "tabCheck" | "tabError">,
) {
  const extras = [
    count === undefined ? undefined : String(count),
    hasContent ? words.tabFilled : undefined,
    hasContent && check ? words.tabCheck : undefined,
    error ? words.tabError : undefined,
  ].filter((part) => part !== undefined);
  return extras.length ? [label, ...extras].join(", ") : undefined;
}

/** A tab's insides: the pill under the current one, icon, label, count, then the content and error markers. */
export function TabContent({
  label,
  icon: Icon,
  count,
  hasContent,
  check,
  error,
  current,
}: TabParts & { current: boolean }) {
  return (
    <>
      {current && <TabPill />}
      {Icon && <Icon className="size-4 shrink-0" aria-hidden="true" />}
      {label}
      {count !== undefined && (
        <span aria-hidden="true" className="badge badge-sm badge-primary">
          {count}
        </span>
      )}
      {/* A tab to check carries the "?" a value in doubt has everywhere: told from "filled in" by its shape. */}
      {hasContent && !error && check && (
        <CircleQuestionMark
          aria-hidden="true"
          data-tab-marker="check"
          className="text-warning-ink size-4 shrink-0"
        />
      )}
      {hasContent && !error && !check && (
        <span
          aria-hidden="true"
          data-tab-marker="content"
          className="size-1.5 shrink-0 rounded-full bg-current"
        />
      )}
      {error && (
        <CircleAlert aria-hidden="true" data-tab-marker="error" className="text-error-ink size-4 shrink-0" />
      )}
    </>
  );
}

/**
 * Keeps the tab at `index` in view when the bar scrolls sideways, without
 * scrolling the page (scrollIntoView would).
 */
function keepTabInView(bar: HTMLElement | null, index: number) {
  const tab = bar?.children[index] as HTMLElement | undefined;
  if (!bar || !tab || bar.scrollWidth <= bar.clientWidth) return;
  const start = tab.offsetLeft;
  const end = start + tab.offsetWidth;
  if (start < bar.scrollLeft) bar.scrollLeft = start;
  else if (end > bar.scrollLeft + bar.clientWidth) bar.scrollLeft = end - bar.clientWidth;
}

/** Where each bar (by label) last had its pill, where that slid from, and when it started and left. */
const pills = new Map<string, { index: number; from: number; started: number; left: number }>();
/** A bar mounted within this of one with its label leaving stands in for it (ms). */
const HANDOVER = 200;

/**
 * The bar's layout: the current tab kept in view (after paint), and its
 * underline slid there (`useTabSlide`).
 */
export function useTabBar(bar: RefObject<HTMLElement | null>, index: number, label: string) {
  // After paint, when layout is done and its reads are cheap.
  useEffect(() => {
    keepTabInView(bar.current, index);
  }, [bar, index, label]);
  useTabSlide(bar, index, label);
}

/**
 * Slides the current tab's underline (its `[data-tab-pill]`, a child of the
 * tab at `index` among `bar`'s children) there, before paint, from the tab
 * that was current. The places are kept by `label`, not in the component: a
 * page whose tabs are separate routes (the planner) mounts a new bar on each,
 * mid-slide, and that bar carries the slide on. The homepage's tour switches
 * (`ProductTour`) use it too.
 */
export function useTabSlide(bar: RefObject<HTMLElement | null>, index: number, label: string) {
  useLayoutEffect(() => {
    const el = bar.current;
    const now = performance.now();
    const last = pills.get(label);
    const recent = last && now - last.left < HANDOVER ? last : undefined;
    const state =
      recent?.index === index ? recent : { index, from: recent?.index ?? index, started: now, left: now };
    pills.set(label, state);
    const tab = el?.children[index] as HTMLElement | undefined;
    const from = el?.children[state.from] as HTMLElement | undefined;
    const pill = tab?.querySelector<HTMLElement>("[data-tab-pill]");
    if (tab && from && pill && from !== tab) {
      pill.style.setProperty("--tab-pill-x", `${from.offsetLeft - tab.offsetLeft}px`);
      pill.style.setProperty("--tab-pill-scale", String(from.offsetWidth / tab.offsetWidth));
      pill.style.setProperty("--tab-pill-delay", `${state.started - now}ms`);
      pill.dataset.slide = "";
    }
    return () => {
      state.left = performance.now();
    };
  }, [bar, index, label]);
}

import type { LucideIcon } from "lucide-react";
import type { RefObject } from "react";
import type { Accent } from "./accents";

import { CircleAlert } from "lucide-react";
import { useEffect, useLayoutEffect } from "react";
import { accentClass } from "./accents";

// The one tabs look, shared by `TabNav` (page tabs: links in a nav) and
// `FormTabs` (form tabs: a tablist whose panels switch in place). Only the
// behaviour differs; the bar, the tabs, the current tab's pill, the icon, the
// count and the markers are drawn here. It is the phone footer nav's look
// (`TabBar`, B-1168), on its solid surface.

/**
 * The bar: the footer nav's 48px (its 2px padding leaves 44px tabs), fully
 * rounded, on the solid `--tab-bar-surface` (no glass, no blur) with its
 * shadow. Full width on phones, fit to its tabs from `sm`; when the tabs don't
 * fit it scrolls sideways (the page doesn't). `isolate` keeps the pill, drawn
 * under every label, above the bar's own surface.
 */
export const TAB_BAR =
  "relative isolate flex min-h-(--tab-bar-bar) w-full max-w-full overflow-x-auto rounded-full bg-(--tab-bar-surface) p-0.5 shadow-lg [scrollbar-width:none] sm:w-fit";

/**
 * One tab: 44px, rounded like the pill so the focus ring, drawn inside it in
 * the bar's content colour, follows the curve. Selected text and icon are
 * base-content in light and white in dark on every bar, accented or not: only
 * the pill (`TabPill`) carries colour. A hover tints the pill's place. Equal
 * tabs on phones.
 */
export function tabClass(current: boolean) {
  return `motion-tab-label relative flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full px-4 text-sm whitespace-nowrap focus-visible:-outline-offset-2! focus-visible:outline-(--tab-bar-content)! sm:flex-none ${
    current
      ? "font-semibold text-[light-dark(var(--color-base-content),white)]"
      : "text-muted font-medium before:absolute before:inset-1 before:-z-10 before:rounded-full hover:before:bg-base-content/5"
  }`;
}

/**
 * The current tab's pill, 4px inside its tab: the accent's soft fill, else
 * `--nav-current-fill`, as in the footer nav. It is a child of the tab, so it
 * scrolls and resizes with it and is in the server's page; `useTabBar` starts
 * its slide (`[data-tab-pill]` in app.css).
 */
function TabPill({ accent }: { accent?: Accent }) {
  return (
    <span
      aria-hidden="true"
      data-tab-pill
      className={`absolute inset-1 -z-10 rounded-full forced-colors:border-2 forced-colors:border-[Highlight] ${accent ? accentClass(accent, "soft") : "bg-(--nav-current-fill)"}`}
    />
  );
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
  /** Form tabs: an alert icon saying a field on the tab has an error (read as "has an error"). */
  error?: boolean;
};

/**
 * The tab's accessible name when it shows more than its label ("List, 12",
 * "Details, filled in, has an error"), else undefined (the label names it).
 */
export function tabName({ label, count, hasContent, error }: TabParts) {
  const extras = [
    count === undefined ? undefined : String(count),
    hasContent ? "filled in" : undefined,
    error ? "has an error" : undefined,
  ].filter((part) => part !== undefined);
  return extras.length ? [label, ...extras].join(", ") : undefined;
}

/** A tab's insides: the pill under the current one, icon, label, count, then the content and error markers. */
export function TabContent({
  label,
  icon: Icon,
  count,
  hasContent,
  error,
  accent,
  current,
}: TabParts & { accent?: Accent; current: boolean }) {
  const countBadge = accent ? `border-transparent ${accentClass(accent, "solid")}` : "badge-primary";
  return (
    <>
      {current && <TabPill accent={accent} />}
      {Icon && <Icon className="size-4 shrink-0" aria-hidden="true" />}
      {label}
      {count !== undefined && (
        <span aria-hidden="true" className={`badge badge-sm ${countBadge}`}>
          {count}
        </span>
      )}
      {hasContent && !error && (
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
 * The bar's layout: the current tab kept in view (after paint), and its pill
 * slid there (before paint) from the tab that was current. The places are kept by `label`, not in the
 * component: a page whose tabs are separate routes (the planner) mounts a new
 * bar on each, mid-slide, and that bar carries the slide on.
 */
export function useTabBar(bar: RefObject<HTMLElement | null>, index: number, label: string) {
  // After paint, when layout is done and its reads are cheap.
  useEffect(() => {
    keepTabInView(bar.current, index);
  }, [bar, index, label]);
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
      const start = from.offsetLeft - tab.offsetLeft;
      const end = tab.offsetWidth - from.offsetWidth - start;
      pill.style.setProperty("--tab-pill-start", `${start}px`);
      pill.style.setProperty("--tab-pill-end", `${end}px`);
      pill.style.setProperty("--tab-pill-delay", `${state.started - now}ms`);
      pill.dataset.slide = "";
    }
    return () => {
      state.left = performance.now();
    };
  }, [bar, index, label]);
}

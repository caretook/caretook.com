// A group's sections (Timeline and Providers now; Medications and Assistant
// later), from the `GROUP_SECTIONS` registry, rendered twice by the /app frame.

import type { GroupSection } from "~/lib/app-shell/groupSections";

import { useState } from "react";
import { Link, useNavigation } from "react-router";
import { JotIcon } from "~/components/quick-entry/JotIcon";
import { JOT } from "~/components/quick-entry/quickEntryCopy";
import { ICON, navLinkClass } from "~/components/ui";
import { GROUP_SECTIONS, isTabBarHidden, sectionCurrent } from "~/lib/app-shell/groupSections";
import { useKeyboardOpen } from "~/lib/app-shell/keyboard";
import { openQuickEntry } from "~/lib/assistant/quickEntryOpen";

/**
 * The pathname the sections should show as current: the one being navigated
 * to while a navigation is pending (so a tap responds at once, even when the
 * target's loader is slow), else the current one. A cancelled or failed
 * navigation leaves `navigation.location` unset, so it falls back by itself.
 */
function useTargetPathname(pathname: string): string {
  return useNavigation().location?.pathname ?? pathname;
}

/**
 * The header's `sections` region on wide screens: links to the group's
 * sections. Below `lg` they're icons only (the label stays as screen-reader
 * text and is the hover hint), so from `sm` to `lg` they leave the group menu
 * and the account menu room (B-848).
 */
export function SectionNav({ groupId, pathname }: { groupId: string; pathname: string }) {
  const target = useTargetPathname(pathname);
  return (
    <nav aria-label="Group sections">
      <ul className="flex items-center gap-1">
        {GROUP_SECTIONS.map((section) => {
          const current = sectionCurrent(section, target, groupId);
          const Icon = section.icon;
          return (
            <li key={section.id}>
              <Link
                to={section.path(groupId)}
                prefetch="render"
                aria-current={current}
                title={section.label}
                className={navLinkClass(!!current)}
              >
                <Icon className={ICON} aria-hidden="true" />
                <span className="max-lg:sr-only">{section.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * The phone tab bar under the outlet (hidden on the entry page): a thin
 * rounded bar (`--tab-bar-bar`, 3.5rem) floating clear of the screen's edges,
 * `--tab-bar-bottom` up (just above the home indicator where there's a bottom
 * safe area, `app.css`), on a translucent surface of its own over a strong
 * blur (`--tab-bar-glass`, over `--tab-bar-surface`: light `base-100` in
 * light, `base-300` in dark; solid where `backdrop-filter` isn't supported).
 * The group's sections split in two halves (`data-tab-bar-half`): the first
 * half of them left, the rest right, each an equal full-height icon link.
 * With `jot` (where the frame offers quick entry) a centre gap between the
 * halves holds the Jot circle (`data-tab-bar-jot`, `--tab-bar-jot` wide,
 * raised `--tab-bar-jot-rise` above the bar's top edge, its own shadow): a
 * button named Jot that opens the quick entry sheet (`openQuickEntry`). The
 * kit's `Button` has no raised-circle form, so it's a plain button styled
 * here. Each half has its own `primary` pill (`data-tab-bar-indicator`, the
 * shown one `data-current`) with the bar's radius, its slot's full height: it
 * slides within its half to the new section (`transform`, `--motion`) and
 * fades out when the current section moves to the other half, whose pill
 * fades in; none of it under reduced motion. The clip that keeps a pill in
 * its half is the half's (`overflow-hidden`), not the bar's, so the raised
 * circle isn't cut off. The links round like the pill, so the focus ring,
 * drawn inside the link in the bar's content colour, follows it. Each link is
 * named by its section (`aria-label`, and the same `title`). It's fixed, so
 * it also renders a spacer of `--tab-bar-height` (the bar, the circle's
 * overhang, its gap and its bottom offset) in the page flow: the last thing
 * on any group screen scrolls clear of it, with no screen needing to know the
 * bar exists. It sits under modals (`z-40`; `Sheet`'s overlay is `z-50`), so
 * a bottom sheet covers it. While the on-screen keyboard is open
 * (`useKeyboardOpen`) it slides off the bottom, circle and all, `inert` and
 * `aria-hidden`, and `data-keyboard-open` is set; it returns when the
 * keyboard closes (the spacer stays, so the page doesn't jump). Tests select
 * it by `data-tab-bar`.
 */
export function TabBar({ groupId, pathname, jot }: { groupId: string; pathname: string; jot: boolean }) {
  const target = useTargetPathname(pathname);
  const keyboard = useKeyboardOpen();
  if (isTabBarHidden(pathname, groupId)) return null;
  const split = Math.ceil(GROUP_SECTIONS.length / 2);
  const half = (sections: readonly GroupSection[]) => (
    <TabBarHalf sections={sections} groupId={groupId} target={target} />
  );
  return (
    <>
      <div aria-hidden="true" data-tab-bar-spacer className="h-(--tab-bar-height) sm:hidden print:hidden" />
      <nav
        aria-label="Group sections"
        data-tab-bar
        data-keyboard-open={keyboard || undefined}
        aria-hidden={keyboard || undefined}
        inert={keyboard}
        className={`fixed inset-x-4 bottom-(--tab-bar-bottom) z-40 mx-auto flex h-(--tab-bar-bar) max-w-sm rounded-full bg-(--tab-bar-glass) p-0.5 text-(--tab-bar-content) shadow-lg backdrop-blur-xl motion-safe:transition-transform motion-safe:duration-(--motion) motion-safe:ease-(--motion-ease) sm:hidden print:hidden ${
          keyboard ? "translate-y-[calc(100%+var(--tab-bar-jot-rise)+var(--tab-bar-bottom)+1rem)]" : ""
        }`}
      >
        {half(GROUP_SECTIONS.slice(0, split))}
        {jot && (
          <div className="relative w-(--tab-bar-jot-gap) shrink-0">
            <button
              type="button"
              onClick={openQuickEntry}
              aria-haspopup="dialog"
              aria-label={JOT}
              title={JOT}
              data-tab-bar-jot
              className="absolute top-[calc(-0.125rem-var(--tab-bar-jot-rise))] left-1/2 flex size-(--tab-bar-jot) -translate-x-1/2 items-center justify-center rounded-full bg-(--tab-bar-jot-fill) text-(--tab-bar-jot-ink) shadow-lg"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-[3px] rounded-full border-[1.5px] border-current"
              />
              <JotIcon className="size-10" />
            </button>
          </div>
        )}
        {half(GROUP_SECTIONS.slice(split))}
      </nav>
    </>
  );
}

/** One half of the tab bar: its sections' links over its own pill. */
function TabBarHalf({
  sections,
  groupId,
  target,
}: {
  sections: readonly GroupSection[];
  groupId: string;
  target: string;
}) {
  const currentIndex = sections.findIndex((section) => sectionCurrent(section, target, groupId));
  // Where the pill last stood: it fades out there when the current section leaves this half.
  const [held, setHeld] = useState(Math.max(currentIndex, 0));
  if (currentIndex >= 0 && currentIndex !== held) setHeld(currentIndex);
  const here = currentIndex >= 0;
  return (
    <div data-tab-bar-half className="relative flex flex-1 overflow-hidden rounded-full">
      <span
        aria-hidden="true"
        data-tab-bar-indicator
        data-current={here || undefined}
        className={`absolute inset-y-0 start-0 rounded-full bg-primary motion-safe:transition-[transform,opacity] motion-safe:duration-(--motion) motion-safe:ease-(--motion-ease) ${
          here ? "opacity-100" : "opacity-0"
        }`}
        style={{
          width: `${100 / sections.length}%`,
          transform: `translateX(${(here ? currentIndex : held) * 100}%)`,
        }}
      />
      {sections.map((section) => {
        const current = sectionCurrent(section, target, groupId);
        const Icon = section.icon;
        return (
          <Link
            key={section.id}
            to={section.path(groupId)}
            prefetch="render"
            aria-current={current}
            aria-label={section.label}
            title={section.label}
            className={`relative flex min-w-11 flex-1 items-center justify-center rounded-full focus-visible:-outline-offset-2! focus-visible:outline-(--tab-bar-content)! ${
              current ? "text-primary-content" : "text-(--tab-bar-content)/75"
            }`}
          >
            <Icon className="size-5" aria-hidden="true" />
          </Link>
        );
      })}
    </div>
  );
}

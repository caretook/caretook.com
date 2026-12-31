// A group's sections (Timeline and Providers now; Medications and Assistant
// later), from the `GROUP_SECTIONS` registry, rendered twice by the /app frame.

import type { FrameSection } from "~/lib/app-shell/groupSections";

import { memo, useRef, useState } from "react";
import { frame } from "@caretook/data/i18n";
import { useNavigation } from "react-router";
import { ICON, navLinkClass, PRESS_OVER, PrefetchLink, useKeyboardOpen } from "~/components/ui";
import { GROUP_SECTIONS, isTabBarHidden, sectionCurrent, TAB_TAP } from "~/lib/app-shell/groupSections";
import { useInSetupFlow } from "~/lib/app-shell/setupFlow";
import { useText } from "~/lib/i18n/useText";
import { JotButton } from "./JotButton";
import { useFittingLabels } from "./useFittingLabels";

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
 * sections, with their words from `lg`. Below it the words show only while
 * all four fit beside the group's whole name (`useFittingLabels`), else none
 * do (the label stays as screen-reader text and is the hover hint), so the
 * links never run into the group menu or the account menu (B-848).
 */
export const SectionNav = memo(function SectionNav({
  groupId,
  pathname,
}: {
  groupId: string;
  pathname: string;
}) {
  const t = useText(frame);
  const target = useTargetPathname(pathname);
  const nav = useRef<HTMLElement>(null);
  useFittingLabels(nav, GROUP_SECTIONS.map((section) => t(`sections.${section.id}`)).join());
  return (
    <nav ref={nav} aria-label={t("sections.label")} className="group/sections">
      <ul className="flex items-center gap-1">
        {GROUP_SECTIONS.map((section) => {
          const current = sectionCurrent(section, target, groupId);
          const Icon = section.icon;
          return (
            <li key={section.id}>
              <PrefetchLink
                to={section.path(groupId)}
                state={TAB_TAP}
                aria-current={current}
                title={t(`sections.${section.id}`)}
                className={navLinkClass(!!current)}
              >
                <Icon className={ICON} aria-hidden="true" />
                <span className="motion-tab-label max-lg:group-data-[labels=icons]/sections:sr-only">
                  {t(`sections.${section.id}`)}
                </span>
              </PrefetchLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
});

/**
 * The phone tab bar under the outlet (hidden on the entry page): a thin
 * rounded bar (`--tab-bar-bar`, 48px) floating clear of the screen's edges,
 * `--tab-bar-bottom` up (the bottom safe area, less 13px on iOS, where that
 * still clears the home indicator, `app.css`), on a translucent surface of its own over a strong
 * blur (`--tab-bar-glass`, over `--tab-bar-surface`: light `base-100` in
 * light, `base-300` in dark; solid where `backdrop-filter` isn't supported).
 * The group's sections split in two halves (`data-tab-bar-half`): the first
 * half of them left, the rest right, each an equal full-height icon link
 * (44px inside the bar's 2px edge). With `jot` (where the frame offers quick
 * entry) a centre gap between the halves holds the Jot circle (`JotButton`,
 * `data-tab-bar-jot`, `--tab-bar-jot` wide, raised `--tab-bar-jot-rise` above
 * the bar's top edge, so it runs a little past the bottom one). Each half has
 * its own pill (`data-tab-bar-indicator`, the shown one `data-current`), its
 * slot's full size: inside it, 4px in, the current section's tint
 * (`data-tab-bar-tint`, `--nav-current-fill`, the header's too; the current
 * icon is `--nav-current-ink`, B-1129). It slides within its half to the new
 * section (`transform`, `--motion`) and fades out when the current section
 * moves to the other half, whose pill fades in; none of it under reduced
 * motion. The clip that keeps a pill in its half is the half's
 * (`overflow-hidden`), not the bar's, so the raised circle isn't cut off. The
 * links round like the pill, so the focus ring, drawn inside the link in the
 * bar's content colour, follows it; pressed, a link fills the tint's shape at
 * once (`PRESS_OVER`, clipped to its content box), before the pill moves. Each link is named by its section
 * (`aria-label`, and the same `title`). It's fixed, so it also renders a
 * spacer of `--tab-bar-height` (the bar, the circle's rise, its gap and its
 * bottom offset) in the page flow: the last thing on any group screen scrolls
 * clear of it, with no screen needing to know the bar exists. It sits under
 * modals (`z-40`; `Sheet`'s overlay is `z-50`), so a bottom sheet covers it.
 * While the on-screen keyboard is open (`useKeyboardOpen`) it slides off the
 * bottom, circle and all, `inert` and `aria-hidden`, and `data-keyboard-open`
 * is set; it returns when the keyboard closes (the spacer stays, so the page
 * doesn't jump). Tests select it by `data-tab-bar`. In a group's setup flow
 * (`useInSetupFlow`) it and its spacer are not rendered (B-2083). Memoized,
 * as `SectionNav` is: a frame render with the same props renders neither again.
 */
export const TabBar = memo(function TabBar({
  groupId,
  pathname,
  jot,
}: {
  groupId: string;
  pathname: string;
  jot: boolean;
}) {
  const t = useText(frame);
  const target = useTargetPathname(pathname);
  const keyboard = useKeyboardOpen();
  const inFlow = useInSetupFlow(groupId);
  if (isTabBarHidden(pathname, groupId) || inFlow) return null;
  const split = Math.ceil(GROUP_SECTIONS.length / 2);
  const half = (sections: readonly FrameSection[]) => (
    <TabBarHalf sections={sections} groupId={groupId} target={target} />
  );
  return (
    <>
      <div aria-hidden="true" data-tab-bar-spacer className="h-(--tab-bar-height) sm:hidden print:hidden" />
      <nav
        aria-label={t("sections.label")}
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
            <JotButton
              place="bar"
              groupId={groupId}
              className="absolute top-[calc(-0.125rem-var(--tab-bar-jot-rise))] left-1/2 -translate-x-1/2"
            />
          </div>
        )}
        {half(GROUP_SECTIONS.slice(split))}
      </nav>
    </>
  );
});

/** One half of the tab bar: its sections' links over its own pill. */
function TabBarHalf({
  sections,
  groupId,
  target,
}: {
  sections: readonly FrameSection[];
  groupId: string;
  target: string;
}) {
  const t = useText(frame);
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
        className={`absolute inset-y-0 start-0 p-1 motion-safe:transition-[transform,opacity] motion-safe:duration-(--motion) motion-safe:ease-(--motion-ease) ${
          here ? "opacity-100" : "opacity-0"
        }`}
        style={{
          width: `${100 / sections.length}%`,
          transform: `translateX(${(here ? currentIndex : held) * 100}%)`,
        }}
      >
        <span
          data-tab-bar-tint
          className="block size-full rounded-full bg-(--nav-current-fill) forced-colors:border-2 forced-colors:border-[Highlight]"
        />
      </span>
      {sections.map((section) => {
        const current = sectionCurrent(section, target, groupId);
        const Icon = section.icon;
        return (
          <PrefetchLink
            key={section.id}
            to={section.path(groupId)}
            state={TAB_TAP}
            aria-current={current}
            aria-label={t(`sections.${section.id}`)}
            title={t(`sections.${section.id}`)}
            className={`relative flex min-w-11 flex-1 items-center justify-center rounded-full bg-clip-content p-1 ${PRESS_OVER} focus-visible:-outline-offset-2! focus-visible:outline-(--tab-bar-content)! ${
              current ? "text-(--nav-current-ink)" : "text-(--tab-bar-content)/75"
            }`}
          >
            <Icon className="size-5" aria-hidden="true" />
          </PrefetchLink>
        );
      })}
    </div>
  );
}

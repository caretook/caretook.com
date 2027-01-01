import type { LucideIcon } from "lucide-react";

import { useRef } from "react";
import { useLocation, useNavigation } from "react-router";
import { useKitText } from "./kitWords";
import { PrefetchLink } from "./prefetch";
import { TAB_BAR, TabContent, pressWithoutFocus, tabClass, tabName, useTabBar } from "./tabLook";

export type TabNavTab = {
  label: string;
  /** The tab's URL. */
  to: string;
  /**
   * Which pathnames count as this tab. By default, its own pathname and any
   * path under it (a sheet opened over it); a `match` replaces that.
   */
  match?: (pathname: string) => boolean;
  /**
   * Whether this is the current tab, overriding the path match: for tabs
   * told apart by something other than their path (a search parameter).
   */
  current?: boolean;
  /** An icon before the label (decorative: hidden from the accessible name). */
  icon?: LucideIcon;
  /** A count after the label, a small badge, read as part of the name ("List, 12"). */
  count?: number;
  /** Replace the history entry instead of adding one. */
  replace?: boolean;
};

const pathOf = (to: string) => to.split(/[?#]/, 1)[0]!.replace(/\/+$/, "");

const claims = (tab: TabNavTab, pathname: string) => {
  if (tab.current !== undefined) return tab.current;
  if (tab.match) return tab.match(pathname);
  const own = pathOf(tab.to);
  return pathname === own || pathname.startsWith(`${own}/`);
};

/**
 * A page's tabs, when each tab has its own URL: links in a `nav` named
 * `label`, not an ARIA tablist (switching tabs is navigation). The current
 * tab (the first that claims the path, or says it's `current`) has
 * `aria-current="page"`, taken from the pending navigation so a tap marks it
 * at once, before its loader finishes; a cancelled navigation falls back to
 * the current path. The links load their pages' code ahead (`PrefetchLink`), so a switch works offline.
 *
 * The look (shared with `FormTabs`, in `tabLook.tsx`): 44px tabs on a
 * hairline, the current one in primary's ink over a primary underline that
 * slides to the next one (not under reduced motion), its count primary too,
 * on every page. Full width with equal tabs on phones, fit to its tabs from
 * `sm`; when the tabs don't fit it scrolls sideways (the page doesn't),
 * keeping the current tab in view. A tap doesn't focus a tab, so no
 * ring is left on it. `className` is for the outer element only.
 */
export function TabNav({
  label,
  tabs,
  className = "",
}: {
  label: string;
  tabs: readonly TabNavTab[];
  className?: string;
}) {
  const words = useKitText();
  const { pathname } = useLocation();
  const target = useNavigation().location?.pathname ?? pathname;
  const current = tabs.findIndex((tab) => claims(tab, target));
  const nav = useRef<HTMLElement>(null);
  useTabBar(nav, current, label);

  return (
    <nav ref={nav} aria-label={label} className={`${TAB_BAR} ${className}`}>
      {tabs.map((tab, index) => (
        <PrefetchLink
          key={tab.to}
          to={tab.to}
          replace={tab.replace}
          aria-current={index === current ? "page" : undefined}
          aria-label={tabName(tab, words)}
          className={tabClass(index === current)}
          onMouseDown={pressWithoutFocus}
        >
          <TabContent label={tab.label} icon={tab.icon} count={tab.count} current={index === current} />
        </PrefetchLink>
      ))}
    </nav>
  );
}

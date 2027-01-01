import type { AnchorHTMLAttributes, ReactNode } from "react";
import type { SettingsItem } from "~/lib/app-shell/settingsNav";

import { ChevronRight, ExternalLink } from "lucide-react";
import { useEffect } from "react";
import { Link, Outlet, useLocation, useNavigate, useNavigation } from "react-router";
import { PageBack } from "~/components/shell";
import { Page, PRESS_BG, TITLE_PAGE } from "~/components/ui";
import { isSettingsList, SETTINGS_WIDE_QUERY, settingsCurrent } from "~/lib/app-shell/settingsNav";

/** A row after the subpages that leaves the app: never a subpage, so never current. */
export type SettingsOutsideLink = Omit<SettingsItem, "path"> & {
  link: Pick<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "target" | "rel" | "onClick">;
};

const ROW = `${PRESS_BG} md:active:bg-base-300 flex items-center gap-3 px-4 py-3 md:rounded-field md:px-3 md:py-2`;

/** A row's icon, label and phone-only description, then its `end` mark. */
function RowContent({ item, end }: { item: Omit<SettingsItem, "path">; end: ReactNode }) {
  const Icon = item.icon;
  return (
    <>
      <Icon aria-hidden="true" className="text-base-content/70 size-5 shrink-0 md:size-4" />
      <span className="min-w-0 flex-1">
        {/* In the side nav a label takes the room of its bold self (an unseen
            copy in the same cell), so picking a row never wraps it and moves those below. */}
        <span className="grid">
          <span className="[grid-area:1/1]">{item.label}</span>
          <span
            aria-hidden="true"
            data-label={item.label}
            className="invisible hidden font-semibold [grid-area:1/1] before:content-[attr(data-label)] md:block"
          />
        </span>
        <span className="text-base-content/70 block text-sm font-normal md:hidden">{item.description}</span>
      </span>
      {end}
    </>
  );
}

/**
 * A settings area: its list of subpages and the open subpage (the `Outlet`).
 *
 * - Phones: the list's own page shows only the list; a subpage shows only
 *   itself, under a back link to the list.
 * - Wide screens (`md`, `SETTINGS_WIDE_QUERY`): the list is a side nav beside
 *   the open subpage, and the list's own page opens the first subpage
 *   (`isWideSettings` in the index's loader, and `useWideSettingsRedirect`
 *   here when the window widens on the list).
 *
 * `outside` adds rows after the subpages that leave the app (an outside-link
 * mark in place of the chevron); they are never current or opened first.
 *
 * The current item has `aria-current="page"`. One nav serves both widths, so
 * screen readers meet it once. A tap responds at once, before the subpage's
 * loader finishes: `aria-current` follows the pending navigation (as
 * `SectionNav` and `TabNav` do), and the tapped item shows a small spinner
 * (`data-pending`, `aria-busy`) until the subpage renders; moving between
 * the tabs a row covers shows none. A cancelled
 * navigation leaves `navigation.location` unset, so both fall back.
 */
export function SettingsFrame({
  title,
  listPath,
  items,
  outside = [],
}: {
  title: string;
  listPath: string;
  items: readonly SettingsItem[];
  outside?: readonly SettingsOutsideLink[];
}) {
  const { pathname } = useLocation();
  const navigation = useNavigation();
  const target = navigation.location?.pathname ?? pathname;
  const atList = isSettingsList(pathname, listPath);
  useWideSettingsRedirect(atList ? items[0]?.path : undefined);
  return (
    <Page width="wide" className="md:flex md:items-start md:gap-8 md:space-y-0">
      <nav
        aria-label={title}
        data-settings-nav
        className={`${atList ? "" : "hidden md:block"} md:w-56 md:shrink-0 lg:w-64`}
      >
        {atList ? (
          <h1 className={`mb-4 ${TITLE_PAGE}`}>{title}</h1>
        ) : (
          <p className="text-base-content/70 mb-2 hidden px-3 text-sm font-semibold md:block">{title}</p>
        )}
        <ul className="rounded-box bg-base-100 divide-base-200 divide-y shadow-sm md:divide-y-0 md:bg-transparent md:shadow-none">
          {items.map((item) => {
            const current = settingsCurrent(item, target);
            // Not between two tabs of the row already open.
            const pending = !!current && !settingsCurrent(item, pathname);
            return (
              <li key={item.id}>
                <Link
                  to={item.path}
                  aria-current={current}
                  aria-busy={pending || undefined}
                  data-settings-item={item.id}
                  data-pending={pending || undefined}
                  className={`${ROW} ${current ? "md:bg-base-200 font-semibold" : "md:hover:bg-base-200"}`}
                >
                  <RowContent
                    item={item}
                    end={
                      pending ? (
                        <span
                          aria-hidden="true"
                          className="loading loading-spinner loading-xs text-base-content/60"
                        />
                      ) : (
                        <ChevronRight aria-hidden="true" className="text-base-content/50 size-4 md:hidden" />
                      )
                    }
                  />
                </Link>
              </li>
            );
          })}
          {outside.map((item) => (
            <li key={item.id}>
              <a {...item.link} data-settings-outside={item.id} className={`${ROW} md:hover:bg-base-200`}>
                <RowContent
                  item={item}
                  end={<ExternalLink aria-hidden="true" className="text-base-content/50 size-4 shrink-0" />}
                />
              </a>
            </li>
          ))}
        </ul>
      </nav>
      {!atList && (
        <div className="min-w-0 flex-1 space-y-4">
          <PageBack to={listPath} label={title} className="md:hidden" />
          <Outlet />
        </div>
      )}
    </Page>
  );
}

/** Whether the window is wide enough for the side nav (always false off the client). */
export const isWideSettings = () =>
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(SETTINGS_WIDE_QUERY).matches
    : false;

/**
 * On the list's own page (`firstPath` set), open `firstPath` (replacing the
 * list in history) when the window is or becomes as wide as the side nav, so
 * a wide screen never shows the list with nothing beside it.
 */
function useWideSettingsRedirect(firstPath: string | undefined) {
  const navigate = useNavigate();
  useEffect(() => {
    if (!firstPath) return;
    const query = window.matchMedia(SETTINGS_WIDE_QUERY);
    const follow = () => {
      if (query.matches) void navigate(firstPath, { replace: true });
    };
    follow();
    query.addEventListener("change", follow);
    return () => query.removeEventListener("change", follow);
  }, [navigate, firstPath]);
}

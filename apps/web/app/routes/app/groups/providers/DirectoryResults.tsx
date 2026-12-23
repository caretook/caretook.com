import type { ReactElement } from "react";
import type { ProvidersView, ProviderType } from "@caretook/data/schema";
import type { DirectoryList, DirectoryTab, HomePlace, TagsByRecord } from "~/lib/providers/providerDirectory";
import type { LocalProvider } from "~/lib/providers/providers.sync";

import { labelWords, providers } from "@caretook/data/i18n";
import { providerTypes } from "@caretook/data/labels/providers";
import { Link } from "react-router";
import { HomeRow, ProviderListItem } from "~/components/providers";
import { EmptyState, LINK, List, TITLE_SUB } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { sectionAccent } from "~/lib/app-shell/sectionAccents";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { compareNames, otherTab } from "~/lib/providers/providerDirectory";
import { placeNames } from "~/lib/providers/providerPlaces";

function ProviderList({
  providers: listed,
  home = null,
  placesById,
  label,
  recordTags,
  view,
}: {
  providers: LocalProvider[];
  /** The care recipient's home, at its place among them by name. */
  home?: HomePlace | null;
  placesById: ReadonlyMap<string, string>;
  label: string;
  recordTags?: TagsByRecord;
  view: ProvidersView;
}) {
  const rows: ReactElement[] = listed.map((p) => (
    <ProviderListItem
      key={p.id}
      provider={p}
      places={placeNames(p, placesById)}
      tags={recordTags?.get(p.id)}
      condensed={view === "rows"}
    />
  ));
  if (home) {
    const after = listed.findIndex((p) => compareNames(home, p) < 0);
    rows.splice(
      after < 0 ? rows.length : after,
      0,
      <HomeRow key="home" home={home} look={view === "rows" ? "condensed" : "full"} />,
    );
  }
  return (
    <List label={label} data-view={view}>
      {rows}
    </List>
  );
}

/**
 * A tab's results: current ones (the home among the places), then past ones
 * under their own label, or why nothing shows. While something is searched, a
 * quiet link says how many the other tab has, only when it has some. A status
 * line announces both after each search or filter.
 */
export function DirectoryResults({
  tab,
  total,
  list,
  otherUrl,
  placesById,
  text,
  types,
  tagged = false,
  recordTags,
  view = "rows",
}: {
  tab: DirectoryTab;
  /** Everything on the tab, before filtering. */
  total: number;
  list: DirectoryList<LocalProvider>;
  /** The same search on the other tab. */
  otherUrl: string;
  placesById: ReadonlyMap<string, string>;
  /** What's typed in the search box. */
  text: string;
  /** The kinds chosen: one names itself in the heading and empty line, none or several read as the tab. */
  types: readonly ProviderType[];
  /** Whether a tag filters the list. */
  tagged?: boolean;
  /** Each provider's tags, for the rows' chips. */
  recordTags?: TagsByRecord;
  /** Condensed rows (the default) or the fuller items (`useProvidersView`). */
  view?: ProvidersView;
}) {
  const t = useText(providers);
  const words = useWords();
  const query = text.trim();
  const type = types.length === 1 ? types[0] : null;
  const filtered = !!query || types.length > 0 || tagged;
  const { easyRole } = useGroup();
  const nothing = total === 0 && !filtered;
  const other = query && list.other > 0 ? t(`directory.other.${otherTab(tab)}`, { count: list.other }) : null;
  const otherLink = other && (
    <Link to={otherUrl} className={`${LINK} link-hover text-sm`} data-other-tab="">
      {other}
    </Link>
  );
  return (
    <>
      <p role="status" className="sr-only">
        {nothing
          ? ""
          : [t(`directory.count.${tab}`, { count: list.count }), other].filter(Boolean).join(", ")}
      </p>

      <section aria-labelledby="providers-heading" className="space-y-4">
        <h2 id="providers-heading" className="sr-only">
          {type ? labelWords({ providerTypes }, type, words) : t(`directory.all.${tab}`)}
        </h2>

        {nothing ? (
          <EmptyState {...sectionAccent("providers", { easy: easyRole })}>
            {t(`directory.empty.${tab}`)}
          </EmptyState>
        ) : (
          list.count === 0 && (
            <EmptyState data-empty="">
              {query
                ? t(`directory.noMatch.${type ?? tab}`, { text: query })
                : t(`directory.none.${type ?? tab}`)}
            </EmptyState>
          )
        )}

        {(list.current.length > 0 || list.home) && (
          <ProviderList
            providers={list.current}
            home={list.home}
            placesById={placesById}
            label={t("directory.current")}
            recordTags={recordTags}
            view={view}
          />
        )}

        {list.past.length > 0 && (
          <section aria-labelledby="past-heading" className="space-y-2">
            <h3 id="past-heading" className={`${TITLE_SUB} text-muted`}>
              {t("directory.past")}
            </h3>
            <ProviderList
              providers={list.past}
              placesById={placesById}
              label={t("directory.past")}
              recordTags={recordTags}
              view={view}
            />
          </section>
        )}

        {otherLink && <p>{otherLink}</p>}
      </section>
    </>
  );
}

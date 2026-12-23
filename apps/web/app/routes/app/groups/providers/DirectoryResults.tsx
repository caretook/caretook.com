import type { ProvidersView, ProviderType } from "@caretook/data/schema";
import type { DirectoryList, TagsByRecord } from "~/lib/providers/providerDirectory";
import type { LocalProvider } from "~/lib/providers/providers.sync";

import { labelWords, providers } from "@caretook/data/i18n";
import { providerTypes } from "@caretook/data/labels/providers";
import { EmptyState, List, TITLE_SUB } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { sectionAccent } from "~/lib/app-shell/sectionAccents";
import { useText } from "~/lib/i18n/useText";
import { placeNames } from "~/lib/providers/providerPlaces";
import { useWords } from "~/lib/i18n/useWords";
import { ProviderListItem } from "~/components/providers";

function ProviderList({
  providers: listed,
  placesById,
  label,
  recordTags,
  view,
}: {
  providers: LocalProvider[];
  placesById: ReadonlyMap<string, string>;
  label: string;
  recordTags?: TagsByRecord;
  view: ProvidersView;
}) {
  return (
    <List label={label} data-view={view}>
      {listed.map((p) => (
        <ProviderListItem
          key={p.id}
          provider={p}
          places={placeNames(p, placesById)}
          tags={recordTags?.get(p.id)}
          condensed={view === "rows"}
        />
      ))}
    </List>
  );
}

/**
 * The directory's results: current providers, then past ones under their own
 * label, or why nothing shows. A status line announces how many match after
 * each search or filter.
 */
export function DirectoryResults({
  total,
  list,
  placesById,
  text,
  types,
  tagged = false,
  recordTags,
  view = "rows",
}: {
  /** Every provider in the group, before filtering. */
  total: number;
  list: DirectoryList<LocalProvider>;
  placesById: ReadonlyMap<string, string>;
  /** What's typed in the search box. */
  text: string;
  /** The types chosen: one names the kind in the heading and empty line, none or several read as providers. */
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
  const shown = list.current.length + list.past.length;
  const type = types.length === 1 ? types[0] : null;
  const kind = type ?? "all";
  const filtered = !!text.trim() || types.length > 0 || tagged;
  const { easyRole } = useGroup();
  const emptyMark = filtered ? undefined : sectionAccent("providers", { easy: easyRole });
  return (
    <>
      <p role="status" className="sr-only">
        {total === 0 ? "" : t("directory.count", { count: shown })}
      </p>

      <section aria-labelledby="providers-heading" className="space-y-4">
        <h2 id="providers-heading" className="sr-only">
          {type ? labelWords({ providerTypes }, type, words) : t("directory.all")}
        </h2>

        {total === 0 ? (
          <EmptyState {...emptyMark}>{t("directory.empty")}</EmptyState>
        ) : (
          shown === 0 && (
            <EmptyState data-empty="">
              {text.trim()
                ? t(`directory.noMatch.${kind}`, { text: text.trim() })
                : t(`directory.none.${kind}`)}
            </EmptyState>
          )
        )}

        {list.current.length > 0 && (
          <ProviderList
            providers={list.current}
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
      </section>
    </>
  );
}

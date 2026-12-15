import type { Words } from "@caretook/data/i18n";
import type { ProviderPhone, ProviderType } from "@caretook/data/schema";
import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";
import type { LocalProvider, ProviderRow } from "~/lib/providers/providers.sync";

import { booklet, labelWords, providerShell } from "@caretook/data/i18n";
import { providerTypes } from "@caretook/data/labels/providers";
import { PROVIDER_TYPES } from "@caretook/data/schema";
import { useId, useMemo } from "react";
import { describedPage } from "~/lib/booklet/booklet";
import { useText } from "~/lib/i18n/useText";
import { activeWords, useWords } from "~/lib/i18n/useWords";
import { providersQuery, toProviders } from "~/lib/providers/providers.sync";
import { useLiveQuery } from "~/lib/sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { BookletPageHeader } from "../BookletPageHeader";

// The booklet's providers list: every provider on the device (not deleted),
// grouped by type in the directory's order (clinicians, practices,
// pharmacies, other), by name within a group; each with its specialty, every
// labelled phone and the address on one line. Every member reads it. Live.

export type ProvidersSheetRow = {
  id: string;
  name: string;
  specialty: string | null;
  phones: ProviderPhone[];
  /** The address on one line, or null. */
  address: string | null;
  past: boolean;
};

export type ProvidersSheetGroup = { type: ProviderType; title: string; rows: ProvidersSheetRow[] };

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

const oneLine = (text: string | null) => {
  const line = (text ?? "")
    .split(/\s*\n\s*/)
    .map((part) => part.trim())
    .filter(Boolean)
    .join(", ");
  return line || null;
};

/** The list's groups, in type order, each by name; deleted providers and empty groups left out. Titled in `words`. */
export const providersSheet = (
  providers: readonly LocalProvider[],
  words: Words = activeWords(),
): ProvidersSheetGroup[] => {
  const live = providers.filter((p) => !p.deletedAt);
  return PROVIDER_TYPES.map((type) => ({
    type,
    title: labelWords({ providerTypes }, type, words),
    rows: live
      .filter((p) => p.type === type)
      .sort((a, b) => collator.compare(a.name, b.name) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((p) => ({
        id: p.id,
        name: p.name,
        specialty: p.specialty?.trim() || null,
        phones: p.phones.filter((phone) => phone.number.trim()),
        address: oneLine(p.address),
        past: p.status === "past",
      })),
  })).filter((group) => group.rows.length > 0);
};

function ProvidersSheet({ groupId, initial, now }: BookletSheetProps<ProviderRow[]>) {
  const headingId = useId();
  const t = useText(booklet);
  const shell = useText(providerShell);
  const words = useWords();
  const query = providersQuery(groupId);
  const rows = useLiveQuery<ProviderRow>(query.sql, query.params, initial);
  const groups = useMemo(() => providersSheet(toProviders(rows), words), [rows, words]);

  return (
    <article
      className="rounded-box border-base-300 bg-base-100 space-y-4 border p-4 wrap-break-word sm:p-6 print:rounded-none print:border-0 print:p-0"
      aria-labelledby={headingId}
      data-booklet-providers=""
    >
      <BookletPageHeader title={t("pages.providers.title")} headingId={headingId} now={now} />
      {groups.length === 0 ? (
        <p className="text-base-content/70" data-providers-empty="">
          {t("providers.none")}
        </p>
      ) : (
        groups.map((group) => (
          <section
            key={group.type}
            aria-labelledby={`${headingId}-${group.type}`}
            className="space-y-1"
            data-providers-group={group.type}
          >
            <h3
              id={`${headingId}-${group.type}`}
              className="border-base-300 border-b text-base font-semibold"
            >
              {group.title}
            </h3>
            <ul className="divide-base-300 divide-y">
              {group.rows.map((row) => (
                <li key={row.id} className="break-inside-avoid py-1.5" data-providers-row={row.id}>
                  <p>
                    <span className="font-semibold" data-providers-field="name">
                      {row.name}
                    </span>
                    {row.specialty && (
                      <span className="text-base-content/70" data-providers-field="specialty">
                        {" · "}
                        {row.specialty}
                      </span>
                    )}
                    {row.past && (
                      <span className="text-base-content/70" data-providers-field="past">
                        {` · ${shell("past")}`}
                      </span>
                    )}
                  </p>
                  {row.phones.length > 0 && (
                    <ul className="flex flex-wrap gap-x-4 text-sm">
                      {row.phones.map((phone, i) => (
                        <li key={`${i}:${phone.number}`} data-providers-phone="">
                          {phone.label && <span className="text-base-content/70">{phone.label}: </span>}
                          <span className="font-semibold">{phone.number}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {row.address && (
                    <p className="text-sm" data-providers-field="address">
                      {row.address}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </article>
  );
}

export const page: BookletPage<ProviderRow[]> = {
  id: "providers",
  order: 50,
  ...describedPage((words) => {
    const t = words.of(booklet);
    return { title: t("pages.providers.title"), purpose: t("pages.providers.purpose"), marks: null };
  }),
  orientation: "portrait",
  visible: () => true,
  load: (db, groupId) => readRows<ProviderRow>(db, providersQuery(groupId)),
  Sheet: ProvidersSheet,
};

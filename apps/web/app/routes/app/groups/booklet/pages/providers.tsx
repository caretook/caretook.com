import type { Words } from "@caretook/data/i18n";
import type { ProviderPhone, ProviderType } from "@caretook/data/schema";
import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";
import type { LocalProvider, ProviderRow } from "~/lib/providers/providers.sync";

import { booklet, labelWords, medicationPrint, providerShell } from "@caretook/data/i18n";
import { providerTypes } from "@caretook/data/labels/providers";
import { PROVIDER_TYPES } from "@caretook/data/schema";
import { useId, useMemo } from "react";
import { AGAIN, SheetFlow } from "~/components/print/SheetFlow";
import { sheetType } from "~/components/print/sheetType";
import { describedPage } from "~/lib/booklet/booklet";
import { bandsLoad } from "~/lib/booklet/sheetFlow";
import { headHeight, headingOf, itemOf, lineOf, SHEET_MM, typeStep } from "~/lib/booklet/typeStep";
import { useText } from "~/lib/i18n/useText";
import { activeWords, useWords } from "~/lib/i18n/useWords";
import { providersQuery, toProviders } from "~/lib/providers/providers.sync";
import { useLiveQuery } from "~/lib/sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { BookletArticle } from "../BookletArticle";
import { BookletPageHeader, useSheetOwner } from "../BookletPageHeader";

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

/** More about a name, after a dot: on the name's line whole, or on the next. */
const Aside = ({ field, children }: { field: string; children: string }) => (
  <span className="text-base-content/70 inline-block" data-providers-field={field}>
    · {children}
  </span>
);

function ProvidersSheet({ groupId, initial, now }: BookletSheetProps<ProviderRow[]>) {
  const headingId = useId();
  const { name: whose } = useSheetOwner(now);
  const t = useText(booklet);
  const shell = useText(providerShell);
  const print = useText(medicationPrint);
  const words = useWords();
  const query = providersQuery(groupId);
  const rows = useLiveQuery<ProviderRow>(query.sql, query.params, initial);
  const groups = useMemo(() => providersSheet(toProviders(rows), words), [rows, words]);
  const items = groups.flatMap((group) => [
    { group, row: null, load: headingOf(group.title) },
    ...group.rows.map((row, i) => ({
      group,
      row,
      load: itemOf(
        [
          lineOf([row.name, row.specialty, row.past && shell("past")].filter(Boolean).join(" · ")),
          row.phones.length > 0 &&
            lineOf(row.phones.map((phone) => `${phone.label ?? ""}: ${phone.number}`).join("    "), 9),
          row.address && lineOf(row.address, 9),
        ],
        i === group.rows.length - 1 ? 5 : 2.6,
      ),
    })),
  ]);
  const bands = [
    {
      key: "providers",
      width: SHEET_MM.width,
      columns: 3,
      items: items.map((item) => item.load),
      under: (item: number) => {
        const heading = items.findIndex((one) => one.group === items[item]?.group);
        return heading < item ? heading : undefined;
      },
      render: (from: number, to: number, again?: number) => {
        const column = items.slice(from, to);
        return (
          <div className="space-y-4 print:space-y-0">
            {groups
              .filter((group) => column.some((one) => one.group === group))
              .map((group) => (
                <section
                  key={group.type}
                  aria-labelledby={`${headingId}-${group.type}`}
                  className="space-y-1 print:space-y-0 print:pb-[2.4mm]"
                  data-providers-group={group.type}
                >
                  {column.some((one) => one.group === group && !one.row) && (
                    <h3
                      id={`${headingId}-${group.type}`}
                      className={`border-base-300 border-b text-base font-semibold ${sheetType.heading}`}
                    >
                      {group.title}
                    </h3>
                  )}
                  {again !== undefined && items[again]?.group === group && (
                    <p
                      className={`border-base-300 border-b text-base font-semibold ${sheetType.heading} ${AGAIN}`}
                    >
                      {print("list.continued", { title: group.title })}
                    </p>
                  )}
                  <ul className="divide-base-300 divide-y print:divide-y-0">
                    {column
                      .flatMap((one) => (one.group === group && one.row ? [one.row] : []))
                      .map((row) => (
                        <li
                          key={row.id}
                          className="break-inside-avoid py-1.5 print:py-[1.3mm]"
                          data-providers-row={row.id}
                        >
                          <p>
                            <span className="font-semibold" data-providers-field="name">
                              {row.name}
                            </span>
                            {row.specialty && (
                              <>
                                {" "}
                                <Aside field="specialty">{row.specialty}</Aside>
                              </>
                            )}
                            {row.past && (
                              <>
                                {" "}
                                <Aside field="past">{shell("past")}</Aside>
                              </>
                            )}
                          </p>
                          {row.phones.length > 0 && (
                            <ul className={`flex flex-wrap gap-x-4 text-sm ${sheetType.small}`}>
                              {row.phones.map((phone, i) => (
                                <li key={`${i}:${phone.number}`} data-providers-phone="">
                                  {phone.label && (
                                    <span className="text-base-content/70">{phone.label}: </span>
                                  )}
                                  <span className="font-semibold">{phone.number}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                          {row.address && (
                            <p className={`text-sm ${sheetType.small}`} data-providers-field="address">
                              {row.address}
                            </p>
                          )}
                        </li>
                      ))}
                  </ul>
                </section>
              ))}
          </div>
        );
      },
    },
  ];
  const step = typeStep([[bandsLoad(bands)]]);

  return (
    <BookletArticle
      headingId={headingId}
      step={step}
      className="space-y-4 print:space-y-[4mm]"
      data-booklet-providers=""
    >
      <BookletPageHeader title={t("pages.providers.title")} headingId={headingId} now={now} />
      {groups.length === 0 ? (
        <p className="text-base-content/70" data-providers-empty="">
          {t("providers.none")}
        </p>
      ) : (
        <SheetFlow
          sides={[bands]}
          step={step}
          top={headHeight(step)}
          title={t("pages.providers.title")}
          whose={whose}
        />
      )}
    </BookletArticle>
  );
}

export const page: BookletPage<ProviderRow[]> = {
  id: "providers",
  order: 50,
  ...describedPage((words) => {
    const t = words.of(booklet);
    return { title: t("pages.providers.title"), purpose: t("pages.providers.purpose"), marks: null };
  }),
  visible: () => true,
  load: (db, groupId) => readRows<ProviderRow>(db, providersQuery(groupId)),
  Sheet: ProvidersSheet,
};

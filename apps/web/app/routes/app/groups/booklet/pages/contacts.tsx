import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";
import type { MemberDetailRow } from "~/lib/care-groups/members.sync";
import type { EmergencyContactRow } from "~/lib/profiles/emergencyContacts.sync";
import type { ProviderRow } from "~/lib/providers/providers.sync";
import type { ContactsPhone, ContactsSection } from "../contactsSheet";
import type { LoadArea, LoadItem } from "~/lib/booklet/typeStep";
import type { ReactNode } from "react";

import { booklet, careText, providerShell } from "@caretook/data/i18n";
import { useId, useMemo } from "react";
import { sheetColumns, sheetType } from "~/components/print/sheetType";
import { describedPage } from "~/lib/booklet/booklet";
import { COLUMN_GAP_MM, headingOf, itemOf, lineOf, SHEET_MM, typeStep } from "~/lib/booklet/typeStep";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { loadMemberDetailRows, memberDetailsQuery } from "~/lib/care-groups/members.sync";
import { loadEmergencyContactRows, useEmergencyContacts } from "~/lib/profiles/emergencyContacts.sync";
import { providersQuery, toProviders } from "~/lib/providers/providers.sync";
import { useLiveQuery } from "~/lib/sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { BookletArticle } from "../BookletArticle";
import { BookletPageHeader } from "../BookletPageHeader";
import { contactsSheet } from "../contactsSheet";

// The booklet's care team contacts page: who to call first, the care team
// with the phones they share, the providers to call (after-hours numbers
// called out) and the pharmacies. Every member gets it, whole.
// From the device's copy, live.

type ContactsRows = {
  memberRows: MemberDetailRow[];
  contactRows: EmergencyContactRow[];
  providerRows: ProviderRow[];
};

const Muted = ({ children }: { children: ReactNode }) => (
  <span className="text-base-content/70">{children}</span>
);

/** More about a name, after a dot: on the name's line whole, or on the next. */
const Aside = ({ children }: { children: string }) => (
  <>
    {" "}
    <span className="text-base-content/70 inline-block">· {children}</span>
  </>
);

function Phone({ phone }: { phone: ContactsPhone }) {
  return (
    <span className="whitespace-nowrap" data-contacts-phone="">
      {phone.number}
      {phone.label && <Muted> ({phone.label})</Muted>}
    </span>
  );
}

const Phones = ({ phones }: { phones: ContactsPhone[] }) =>
  phones.length ? (
    <span className="flex flex-wrap gap-x-3">
      {phones.map((p, i) => (
        <Phone key={i} phone={p} />
      ))}
    </span>
  ) : null;

const LIST = `grid gap-x-6 gap-y-1 sm:grid-cols-2 print:block ${sheetColumns.two}`;
const ROW = "break-inside-avoid print:py-[1.3mm]";
// Call first and Care team are the page's two columns (from `sm`; stacked on a phone). Printed, they stand one over
// the other beside the rest, which takes two thirds of the sheet.
const COLUMN_LIST = "grid gap-y-1 print:block";
const COLUMNS = "grid gap-x-6 gap-y-4 sm:grid-cols-2 print:block print:space-y-[3mm]";
const SIDE = (SHEET_MM.width - COLUMN_GAP_MM) / 3;
const PAIRED = new Set<ContactsSection["id"]>(["callFirst", "careTeam"]);

function SectionBody({ section, headingId }: { section: ContactsSection; headingId: string }) {
  const care = useText(careText);
  const shell = useText(providerShell);
  switch (section.id) {
    case "callFirst":
      return (
        <ol className={COLUMN_LIST}>
          {section.entries.map((e) => (
            <li
              key={e.key}
              className={`flex gap-2 ${ROW}`}
              data-contacts-entry={e.key}
              data-primary={e.isPrimary ? "" : undefined}
            >
              <span className="w-4 shrink-0 text-right tabular-nums print:w-auto">{e.position}.</span>
              <span className="min-w-0">
                <span className="font-semibold" data-contacts-name="">
                  {e.name}
                </span>
                {e.relationship && <Aside>{e.relationship}</Aside>}
                {e.isPrimary && (
                  <span
                    className={`ml-1.5 inline-block rounded border px-1 text-xs font-semibold ${sheetType.badge}`}
                    data-contacts-badge="primary"
                  >
                    {care("emergency.primaryBadge")}
                  </span>
                )}
                <Phones phones={e.phones} />
              </span>
            </li>
          ))}
        </ol>
      );
    case "careTeam":
      return (
        <ul className={COLUMN_LIST}>
          {section.members.map((m) => (
            <li key={m.userId} className={ROW} data-contacts-member={m.userId}>
              <span className="font-semibold" data-contacts-name="">
                {m.name}
              </span>
              {m.relationship && <Aside>{m.relationship}</Aside>}
              <Phones phones={m.phones} />
            </li>
          ))}
        </ul>
      );
    case "providers":
      return (
        <div className="space-y-3">
          <ul className={LIST}>
            {section.providers.map((p) => (
              <li key={p.id} className={ROW} data-contacts-provider={p.id}>
                <span className="font-semibold" data-contacts-name="">
                  {p.name}
                </span>
                {p.specialty && <Aside>{p.specialty}</Aside>}
                <Phones phones={p.phones} />
              </li>
            ))}
          </ul>
          {section.afterHours.length > 0 && (
            <section
              aria-labelledby={`${headingId}-after-hours`}
              className="space-y-1"
              data-contacts-after-hours=""
            >
              <h4 id={`${headingId}-after-hours`} className={`font-semibold ${sheetType.group}`}>
                {shell("phone.afterHours")}
              </h4>
              <ul className={LIST}>
                {section.afterHours.map((a) => (
                  <li key={a.key} className={ROW} data-contacts-after-hours-line="">
                    <span className="font-semibold" data-contacts-name="">
                      {a.name}
                    </span>{" "}
                    <Phone phone={a.phone} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      );
    case "pharmacies":
      return (
        <ul className={LIST}>
          {section.pharmacies.map((p) => (
            <li key={p.id} className={ROW} data-contacts-pharmacy={p.id}>
              <span className="font-semibold" data-contacts-name="">
                {p.name}
              </span>
              <Phones phones={p.phones} />
            </li>
          ))}
        </ul>
      );
  }
}

/** A section's lines, for the page's type: its lists `columns` to the width. */
const sectionLoad = (section: ContactsSection, width: number, columns = 1): LoadArea => {
  const row = (name: string, about: string | null, phones: readonly ContactsPhone[]) =>
    itemOf([
      lineOf([name, about].filter(Boolean).join(" · ")),
      phones.length > 0 && lineOf(phones.map((p) => `${p.number} (${p.label ?? ""})`).join("  ")),
    ]);
  const lists = (): LoadItem[][] => {
    switch (section.id) {
      case "callFirst":
        return [section.entries.map((e) => row(`1.  ${e.name}`, e.relationship, e.phones))];
      case "careTeam":
        return [section.members.map((m) => row(m.name, m.relationship, m.phones))];
      case "pharmacies":
        return [section.pharmacies.map((p) => row(p.name, null, p.phones))];
      case "providers":
        return [
          section.providers.map((p) => row(p.name, p.specialty, p.phones)),
          section.afterHours.map((a) =>
            itemOf([lineOf(`${a.name} ${a.phone.number} (${a.phone.label ?? ""})`)]),
          ),
        ];
    }
  };
  return {
    stack: lists()
      .filter((items) => items.length)
      .flatMap((items) => [
        { width, items: [headingOf(section.title)] },
        { width, columns, items },
      ]),
  };
};

function ContactsSheet({ groupId, initial, now }: BookletSheetProps<ContactsRows>) {
  const headingId = useId();
  const t = useText(booklet);
  const words = useWords();
  const q = useMemo(
    () => ({
      members: memberDetailsQuery(groupId),
      providers: providersQuery(groupId),
    }),
    [groupId],
  );
  const memberRows = useLiveQuery<MemberDetailRow>(q.members.sql, q.members.params, initial.memberRows);
  const contacts = useEmergencyContacts(groupId, initial.contactRows);
  const providerRows = useLiveQuery<ProviderRow>(q.providers.sql, q.providers.params, initial.providerRows);

  const sections = useMemo(
    () =>
      contactsSheet(
        {
          members: memberRows,
          contacts,
          providers: toProviders(providerRows),
        },
        words,
      ),
    [memberRows, contacts, providerRows, words],
  );

  const paired = sections.filter((s) => PAIRED.has(s.id));
  const rest = sections.filter((s) => !PAIRED.has(s.id));
  const beside = paired.length > 0 && rest.length > 0;
  const step = typeStep([
    [
      { stack: paired.map((section) => sectionLoad(section, beside ? SIDE : SHEET_MM.width)) },
      {
        stack: rest.map((section) =>
          sectionLoad(section, beside ? SHEET_MM.width - SIDE - COLUMN_GAP_MM : SHEET_MM.width, 2),
        ),
      },
    ],
  ]);
  const renderSection = (section: ContactsSection) => (
    <section
      key={section.id}
      aria-labelledby={`${headingId}-${section.id}`}
      className="space-y-1 print:space-y-0"
      data-contacts-section={section.id}
    >
      <h3 id={`${headingId}-${section.id}`} className={`text-base font-semibold ${sheetType.heading}`}>
        {section.title}
      </h3>
      <SectionBody section={section} headingId={headingId} />
    </section>
  );

  return (
    <BookletArticle
      headingId={headingId}
      step={step}
      className="space-y-4 print:space-y-[4mm]"
      data-booklet-contacts=""
    >
      <BookletPageHeader title={t("pages.contacts.title")} headingId={headingId} now={now} />
      {sections.length === 0 && <p>{t("contacts.none")}</p>}
      <div
        className={`space-y-4 print:space-y-0 ${beside ? "print:grid print:grid-cols-[1fr_2fr] print:gap-x-[8mm]" : ""}`}
      >
        {paired.length > 0 && (
          <div
            className={paired.length === 2 ? COLUMNS : undefined}
            data-contacts-columns={paired.length === 2 ? "" : undefined}
          >
            {paired.map(renderSection)}
          </div>
        )}
        {rest.length > 0 && (
          <div className="min-w-0 space-y-4 print:space-y-[3mm]">{rest.map(renderSection)}</div>
        )}
      </div>
    </BookletArticle>
  );
}

export const page: BookletPage<ContactsRows> = {
  id: "contacts",
  order: 60,
  ...describedPage((words) => {
    const t = words.of(booklet);
    return { title: t("pages.contacts.title"), purpose: t("pages.contacts.purpose"), marks: null };
  }),
  visible: () => true,
  load: async (db, groupId) => {
    const [memberRows, contactRows, providerRows] = await Promise.all([
      loadMemberDetailRows(db, groupId),
      loadEmergencyContactRows(db, groupId),
      readRows<ProviderRow>(db, providersQuery(groupId)),
    ]);
    return { memberRows, contactRows, providerRows };
  },
  Sheet: ContactsSheet,
};

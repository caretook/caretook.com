import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";
import type { MemberDetailRow } from "~/lib/care-groups/members.sync";
import type { EmergencyContactRow } from "~/lib/profiles/emergencyContacts.sync";
import type { ProviderRow } from "~/lib/providers/providers.sync";
import type { ContactsPhone, ContactsSection } from "../contactsSheet";
import type { FlowListBand } from "~/components/print/SheetFlow";
import type { ReactNode } from "react";

import { booklet, careText, medicationPrint, providerShell } from "@caretook/data/i18n";
import { useId, useMemo } from "react";
import { AGAIN, SheetFlow } from "~/components/print/SheetFlow";
import { sheetType } from "~/components/print/sheetType";
import { describedPage } from "~/lib/booklet/booklet";
import { bandsLoad } from "~/lib/booklet/sheetFlow";
import {
  COLUMN_GAP_MM,
  headHeight,
  headingOf,
  itemOf,
  lineOf,
  SHEET_MM,
  typeStep,
} from "~/lib/booklet/typeStep";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { loadMemberDetailRows, memberDetailsQuery } from "~/lib/care-groups/members.sync";
import { loadEmergencyContactRows, useEmergencyContacts } from "~/lib/profiles/emergencyContacts.sync";
import { providersQuery, toProviders } from "~/lib/providers/providers.sync";
import { useLiveQuery } from "~/lib/sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { BookletArticle } from "../BookletArticle";
import { BookletPageHeader, useSheetOwner } from "../BookletPageHeader";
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

const ROW = "break-inside-avoid print:py-[1.3mm]";
// Call first and Care team stand one over the other beside the rest, which takes two thirds of the sheet.
const SIDE = (SHEET_MM.width - COLUMN_GAP_MM) / 3;
const REST = SHEET_MM.width - SIDE - COLUMN_GAP_MM;
const AFTER_HOURS = "after-hours";
const PAIRED = new Set<ContactsSection["id"]>(["callFirst", "careTeam"]);

/** A section's list: its rows (keyed), and how high each stands. */
type Row = { row: ReactNode; load: ReturnType<typeof itemOf> };

const loadOf = (name: string, about: string | null, phones: readonly ContactsPhone[]) =>
  itemOf([
    lineOf([name, about].filter(Boolean).join(" · ")),
    phones.length > 0 && lineOf(phones.map((p) => `${p.number} (${p.label ?? ""})`).join("  ")),
  ]);

function rowsOf(section: ContactsSection, primary: string): Row[] {
  switch (section.id) {
    case "callFirst":
      return section.entries.map((e) => ({
        load: loadOf(
          `1.  ${e.name}`,
          [e.relationship, e.isPrimary && `${primary}   `].filter(Boolean).join(" ") || null,
          e.phones,
        ),
        row: (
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
                  {primary}
                </span>
              )}
              <Phones phones={e.phones} />
            </span>
          </li>
        ),
      }));
    case "careTeam":
      return section.members.map((m) => ({
        load: loadOf(m.name, m.relationship, m.phones),
        row: (
          <li key={m.userId} className={ROW} data-contacts-member={m.userId}>
            <span className="font-semibold" data-contacts-name="">
              {m.name}
            </span>
            {m.relationship && <Aside>{m.relationship}</Aside>}
            <Phones phones={m.phones} />
          </li>
        ),
      }));
    case "providers":
      return section.providers.map((p) => ({
        load: loadOf(p.name, p.specialty, p.phones),
        row: (
          <li key={p.id} className={ROW} data-contacts-provider={p.id}>
            <span className="font-semibold" data-contacts-name="">
              {p.name}
            </span>
            {p.specialty && <Aside>{p.specialty}</Aside>}
            <Phones phones={p.phones} />
          </li>
        ),
      }));
    case "pharmacies":
      return section.pharmacies.map((p) => ({
        load: loadOf(p.name, null, p.phones),
        row: (
          <li key={p.id} className={ROW} data-contacts-pharmacy={p.id}>
            <span className="font-semibold" data-contacts-name="">
              {p.name}
            </span>
            <Phones phones={p.phones} />
          </li>
        ),
      }));
  }
}

function ContactsSheet({ groupId, initial, now }: BookletSheetProps<ContactsRows>) {
  const headingId = useId();
  const { name: whose } = useSheetOwner(now);
  const t = useText(booklet);
  const care = useText(careText);
  const shell = useText(providerShell);
  const print = useText(medicationPrint);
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
  const labelled =
    (id: string, attribute: Record<`data-${string}`, string>, space = "space-y-1 print:space-y-0") =>
    (children: ReactNode) => (
      <section aria-labelledby={`${headingId}-${id}`} className={space} {...attribute}>
        {children}
      </section>
    );
  /** A list under its heading, as one band of the sheet: `wide` in the two columns beside Call first and Care team. */
  const band = (id: string, level: "h3" | "h4", title: string, rows: readonly Row[], wide: boolean) => ({
    key: id,
    width: !beside ? SHEET_MM.width : wide ? REST : SIDE,
    columns: wide ? 2 : 1,
    title: headingOf(title),
    heading: (again: boolean) => {
      const Heading = again ? "p" : level;
      return (
        <Heading
          id={again ? undefined : `${headingId}-${id}`}
          className={`font-semibold ${level === "h3" ? "text-base" : ""} ${sheetType.heading} ${again ? AGAIN : ""}`}
        >
          {again ? print("list.continued", { title }) : title}
        </Heading>
      );
    },
    items: rows.map((row) => row.load),
    screen: wide ? "grid gap-x-6 gap-y-1 sm:grid-cols-2" : "",
    render: (from: number, to: number) => {
      const List = id === "callFirst" ? "ol" : "ul";
      return <List className="space-y-1 print:space-y-0">{rows.slice(from, to).map(({ row }) => row)}</List>;
    },
  });
  const bandsOf = (section: ContactsSection): FlowListBand[] => {
    // After hours is part of the doctors' section, under a heading of its own.
    const outer = {
      key: section.id,
      wrap: labelled(section.id, { "data-contacts-section": section.id }, "space-y-3 print:space-y-[3mm]"),
    };
    const rows = rowsOf(section, care("emergency.primaryBadge"));
    const own = { ...band(section.id, "h3", section.title, rows, !PAIRED.has(section.id)), outer };
    if (section.id !== "providers" || !section.afterHours.length) return [own];
    const title = shell("phone.afterHours");
    const afterHours = band(
      AFTER_HOURS,
      "h4",
      title,
      section.afterHours.map((a) => ({
        load: itemOf([lineOf(`${a.name} ${a.phone.number} (${a.phone.label ?? ""})`)]),
        row: (
          <li key={a.key} className={ROW} data-contacts-after-hours-line="">
            <span className="font-semibold" data-contacts-name="">
              {a.name}
            </span>{" "}
            <Phone phone={a.phone} />
          </li>
        ),
      })),
      true,
    );
    return [
      own,
      { ...afterHours, outer, joins: true, wrap: labelled(AFTER_HOURS, { "data-contacts-after-hours": "" }) },
    ];
  };
  const sides = [paired, rest].map((part) => part.flatMap(bandsOf)).filter((bands) => bands.length > 0);
  const step = typeStep([sides.map(bandsLoad)]);

  return (
    <BookletArticle
      headingId={headingId}
      step={step}
      className="space-y-4 print:space-y-[4mm]"
      data-booklet-contacts=""
    >
      <BookletPageHeader title={t("pages.contacts.title")} headingId={headingId} now={now} />
      {sections.length === 0 && <p>{t("contacts.none")}</p>}
      {sections.length > 0 && (
        <SheetFlow
          sides={sides}
          step={step}
          top={headHeight(step)}
          title={t("pages.contacts.title")}
          whose={whose}
          template={beside ? "print:grid-cols-[1fr_2fr]" : ""}
          screens={paired.length === 2 ? ["grid gap-x-6 gap-y-4 sm:grid-cols-2 print:block"] : []}
        />
      )}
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

import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";
import type { MemberDetailRow } from "~/lib/care-groups/members.sync";
import type { RecipientDetailsRow } from "~/lib/profiles/recipientDetails";
import type { ProviderRow } from "~/lib/providers/providers.sync";
import type { ContactsPhone, ContactsSection } from "../contactsSheet";
import type { ReactNode } from "react";

import { canReadRecipient } from "@caretook/data/domain";
import { booklet, careText, providerShell } from "@caretook/data/i18n";
import { useId, useMemo } from "react";
import { useGroup } from "~/lib/app-shell/group";
import { describedPage } from "~/lib/booklet/booklet";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { loadMemberDetailRows, memberDetailsQuery } from "~/lib/care-groups/members.sync";
import { toRecipientDetails } from "~/lib/profiles/recipientDetails";
import { loadRecipientDetailsRows, recipientDetailsQuery } from "~/lib/profiles/recipientDetails.sync";
import { providersQuery, toProviders } from "~/lib/providers/providers.sync";
import { useLiveQuery } from "~/lib/sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { BookletPageHeader } from "../BookletPageHeader";
import { contactsSheet } from "../contactsSheet";

// The booklet's care team contacts page: who to call first, the care team
// with the phones they share, the providers to call (after-hours numbers
// called out) and the pharmacies. Every member gets it; the recipient's
// outside contacts join the call-first list only for members who read them
// (a viewer's device doesn't have them). From the device's copy, live.

type ContactsRows = {
  memberRows: MemberDetailRow[];
  detailsRows: RecipientDetailsRow[];
  providerRows: ProviderRow[];
};

const Muted = ({ children }: { children: ReactNode }) => (
  <span className="text-base-content/70">{children}</span>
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

const LIST = "grid gap-x-6 gap-y-1 sm:grid-cols-2 print:grid-cols-2";
// Call first and Care team are the page's two columns (from `sm` and in
// print; stacked on a phone), so each of their lists reads down one column.
const COLUMN_LIST = "grid gap-y-1";
const COLUMNS = "grid gap-x-6 gap-y-4 sm:grid-cols-2 print:grid-cols-2";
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
              className="flex gap-2"
              data-contacts-entry={e.key}
              data-primary={e.isPrimary ? "" : undefined}
            >
              <span className="w-4 shrink-0 text-right tabular-nums">{e.position}.</span>
              <span className="min-w-0">
                <span className="font-semibold" data-contacts-name="">
                  {e.name}
                </span>
                {e.relationship && <Muted> · {e.relationship}</Muted>}
                {e.isPrimary && (
                  <span
                    className="ml-1.5 rounded border px-1 text-xs font-semibold"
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
            <li key={m.userId} data-contacts-member={m.userId}>
              <span className="font-semibold" data-contacts-name="">
                {m.name}
              </span>
              {m.relationship && <Muted> · {m.relationship}</Muted>}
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
              <li key={p.id} data-contacts-provider={p.id}>
                <span className="font-semibold" data-contacts-name="">
                  {p.name}
                </span>
                {p.specialty && <Muted> · {p.specialty}</Muted>}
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
              <h4 id={`${headingId}-after-hours`} className="font-semibold">
                {shell("phone.afterHours")}
              </h4>
              <ul className={LIST}>
                {section.afterHours.map((a) => (
                  <li key={a.key} data-contacts-after-hours-line="">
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
            <li key={p.id} data-contacts-pharmacy={p.id}>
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

function ContactsSheet({ groupId, initial, now }: BookletSheetProps<ContactsRows>) {
  const headingId = useId();
  const { role } = useGroup();
  const t = useText(booklet);
  const words = useWords();
  const q = useMemo(
    () => ({
      members: memberDetailsQuery(groupId),
      details: recipientDetailsQuery(groupId),
      providers: providersQuery(groupId),
    }),
    [groupId],
  );
  const memberRows = useLiveQuery<MemberDetailRow>(q.members.sql, q.members.params, initial.memberRows);
  const detailsRows = useLiveQuery<RecipientDetailsRow>(q.details.sql, q.details.params, initial.detailsRows);
  const providerRows = useLiveQuery<ProviderRow>(q.providers.sql, q.providers.params, initial.providerRows);
  const readsOutside = canReadRecipient(role, "outsideContacts");

  const sections = useMemo(
    () =>
      contactsSheet(
        {
          members: memberRows,
          outsideContacts: readsOutside ? toRecipientDetails(detailsRows[0]).outsideContacts : [],
          providers: toProviders(providerRows),
        },
        words,
      ),
    [memberRows, detailsRows, providerRows, readsOutside, words],
  );

  // With only one of the pair (an empty section is left out), it takes the width.
  const paired = sections.filter((s) => PAIRED.has(s.id));
  const rest = sections.filter((s) => !PAIRED.has(s.id));
  const renderSection = (section: ContactsSection) => (
    <section
      key={section.id}
      aria-labelledby={`${headingId}-${section.id}`}
      className="space-y-1"
      data-contacts-section={section.id}
    >
      <h3 id={`${headingId}-${section.id}`} className="text-base font-semibold">
        {section.title}
      </h3>
      <SectionBody section={section} headingId={headingId} />
    </section>
  );

  return (
    <article
      className="rounded-box border-base-300 bg-base-100 space-y-4 border p-4 wrap-break-word sm:p-6 print:rounded-none print:border-0 print:p-0"
      aria-labelledby={headingId}
      data-booklet-contacts=""
    >
      <BookletPageHeader title={t("pages.contacts.title")} headingId={headingId} now={now} />
      {sections.length === 0 && <p>{t("contacts.none")}</p>}
      {paired.length === 2 ? (
        <div className={COLUMNS} data-contacts-columns="">
          {paired.map(renderSection)}
        </div>
      ) : (
        paired.map(renderSection)
      )}
      {rest.map(renderSection)}
    </article>
  );
}

export const page: BookletPage<ContactsRows> = {
  id: "contacts",
  order: 60,
  ...describedPage((words) => {
    const t = words.of(booklet);
    return { title: t("pages.contacts.title"), purpose: t("pages.contacts.purpose"), marks: null };
  }),
  orientation: "portrait",
  visible: () => true,
  load: async (db, groupId) => {
    const [memberRows, detailsRows, providerRows] = await Promise.all([
      loadMemberDetailRows(db, groupId),
      loadRecipientDetailsRows(db, groupId),
      readRows<ProviderRow>(db, providersQuery(groupId)),
    ]);
    return { memberRows, detailsRows, providerRows };
  },
  Sheet: ContactsSheet,
};

import type { PrintCurrentRow, PrintSheet } from "./printSheet";
import type { ReactNode } from "react";

import { medicationPrint } from "@caretook/data/i18n";
import { MedicationCard } from "~/components/medications";
import { EmptyState, List } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { RECENTLY_STOPPED_DAYS } from "./printSheet";

// The sheet itself: a header that says whose list it is and when it was
// printed, then three tables. Fixed column widths, so the tables fit the
// page at any width (420 included) and long names wrap instead of widening
// it; rows never split across printed pages (app.css). Five columns don't fit
// a phone or a small tablet: on its screen (never on paper) a current
// medication is its card.

const TABLE = "w-full table-fixed border-collapse text-left text-xs sm:text-sm";
const TH =
  "border-base-300 border-b-2 px-1.5 py-1.5 align-bottom font-semibold wrap-break-word hyphens-auto sm:px-2";
const TD = "border-base-300 border-b px-1.5 py-1.5 align-top wrap-break-word sm:px-2";

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-1.5" data-print-section={id}>
      <h2 id={id} className="text-base font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

const Muted = ({ children }: { children: ReactNode }) => (
  <span className="text-base-content/70 block">{children}</span>
);

const Ingredients = ({ children }: { children: ReactNode }) => (
  <span className="text-base-content/70 block font-normal" data-print-ingredients="">
    {children}
  </span>
);

/** A current medication on a phone's screen: the card it has everywhere, with the table's columns as its quiet lines. */
function CurrentCard({ row, groupId }: { row: PrintCurrentRow; groupId: string }) {
  const t = useText(medicationPrint);
  const facts = [
    [t("list.current.for"), row.reason],
    [t("list.current.prescriber"), row.prescriber],
    [t("list.current.started"), row.started],
  ].filter(([, value]) => value);
  return (
    <MedicationCard
      medication={row.medication}
      groupId={groupId}
      open={null}
      within={row.ingredients}
      data-print-card={row.id}
    >
      <p className="text-sm">{[row.dose, row.schedule].filter(Boolean).join(" · ")}</p>
      {[row.form, row.directions].filter(Boolean).map((line) => (
        <p key={line} className="text-muted text-sm">
          {line}
        </p>
      ))}
      {facts.length > 0 && (
        <dl className="mt-0.5 grid grid-cols-[auto_1fr] gap-x-2 text-sm">
          {facts.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted">{label}</dt>
              <dd className="min-w-0 wrap-break-word">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </MedicationCard>
  );
}

/** `allergies` is the allergies and conditions blocks, shown first under the header. */
export function MedicationSheet({
  sheet,
  groupId,
  allergies,
}: {
  sheet: PrintSheet;
  groupId: string;
  allergies?: ReactNode;
}) {
  const t = useText(medicationPrint);
  return (
    <article
      className="rounded-box border-base-300 bg-base-100 space-y-5 border p-4 sm:p-6 print:rounded-none print:border-0 print:p-0"
      aria-labelledby="print-title"
      data-print-sheet
    >
      <header className="space-y-2">
        <h1 id="print-title" className="text-xl font-semibold">
          {t("list.title")}
        </h1>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm sm:grid-cols-[auto_1fr_auto_1fr]">
          <dt className="font-semibold">{t("sheet.name")}</dt>
          <dd data-print-field="name">{sheet.recipient.name || t("sheet.notRecorded")}</dd>
          <dt className="font-semibold">{t("sheet.dateOfBirth")}</dt>
          <dd data-print-field="dateOfBirth">{sheet.recipient.dateOfBirth ?? t("sheet.notRecorded")}</dd>
          <dt className="font-semibold">{t("sheet.careGroup")}</dt>
          <dd data-print-field="group">{sheet.groupName}</dd>
          <dt className="font-semibold">{t("sheet.printed")}</dt>
          <dd data-print-field="printed">{sheet.printedOn}</dd>
        </dl>
      </header>

      {allergies}

      <Section id="print-current" title={t("list.current.title")}>
        {sheet.current.length === 0 ? (
          <EmptyState>{t("list.current.none")}</EmptyState>
        ) : (
          sheet.currentGroups.map((group) => (
            <div key={group.type ?? "none"} className="space-y-1" data-print-group={group.type ?? "none"}>
              <h3 className="text-sm font-semibold">{group.heading}</h3>
              <div className="md:hidden print:hidden">
                <List>
                  {group.rows.map((row) => (
                    <CurrentCard key={row.id} row={row} groupId={groupId} />
                  ))}
                </List>
              </div>
              <table className={`${TABLE} max-md:hidden print:table`}>
                <colgroup>
                  <col className="w-[27%]" />
                  <col className="w-[31%]" />
                  <col className="w-[16%]" />
                  <col className="w-[14%]" />
                  <col className="w-[12%]" />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col" className={TH}>
                      {t("list.current.medication")}
                    </th>
                    <th scope="col" className={TH}>
                      {t("list.current.how")}
                    </th>
                    <th scope="col" className={TH}>
                      {t("list.current.for")}
                    </th>
                    <th scope="col" className={TH}>
                      {t("list.current.prescriber")}
                    </th>
                    <th scope="col" className={TH}>
                      {t("list.current.started")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {group.rows.map((m) => (
                    <tr key={m.id} data-print-medication={m.id}>
                      <th scope="row" className={`${TD} font-semibold`} data-print-title>
                        {m.title}
                        {m.ingredients && <Ingredients>{m.ingredients}</Ingredients>}
                        {m.form && <Muted>{m.form}</Muted>}
                      </th>
                      <td className={TD}>
                        {[m.dose, m.schedule].filter(Boolean).join(" · ")}
                        {m.directions && <Muted>{m.directions}</Muted>}
                      </td>
                      <td className={TD}>{m.reason}</td>
                      <td className={TD} data-print-prescriber>
                        {m.prescriber}
                      </td>
                      <td className={TD}>{m.started}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))
        )}
      </Section>

      <Section id="print-stopped" title={t("list.stopped.title", { count: RECENTLY_STOPPED_DAYS })}>
        {sheet.stopped.length === 0 ? (
          <EmptyState>{t("list.stopped.none", { count: RECENTLY_STOPPED_DAYS })}</EmptyState>
        ) : (
          <table className={TABLE}>
            <colgroup>
              <col className="w-[34%]" />
              <col className="w-[22%]" />
              <col className="w-[44%]" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col" className={TH}>
                  {t("list.stopped.medication")}
                </th>
                <th scope="col" className={TH}>
                  {t("list.stopped.stopped")}
                </th>
                <th scope="col" className={TH}>
                  {t("list.stopped.why")}
                </th>
              </tr>
            </thead>
            <tbody>
              {sheet.stopped.map((m) => (
                <tr key={m.id} data-print-stopped={m.id}>
                  <th scope="row" className={`${TD} font-semibold`} data-print-title>
                    {m.title}
                    {m.ingredients && <Ingredients>{m.ingredients}</Ingredients>}
                  </th>
                  <td className={TD} data-print-when>
                    {t("list.stopped.when", { status: m.statusLabel, date: m.stopped })}
                  </td>
                  <td className={TD} data-print-why>
                    {m.why}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      <Section id="print-contacts" title={t("list.contacts.title")}>
        {sheet.contacts.length === 0 ? (
          <EmptyState>{t("list.contacts.none")}</EmptyState>
        ) : (
          <table className={TABLE}>
            <colgroup>
              <col className="w-[40%]" />
              <col className="w-[25%]" />
              <col className="w-[35%]" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col" className={TH}>
                  {t("list.contacts.name")}
                </th>
                <th scope="col" className={TH}>
                  {t("list.contacts.role")}
                </th>
                <th scope="col" className={TH}>
                  {t("list.contacts.phone")}
                </th>
              </tr>
            </thead>
            <tbody>
              {sheet.contacts.map((c) => (
                <tr key={c.id} data-print-contact={c.id}>
                  <th scope="row" className={`${TD} font-semibold`} data-print-title>
                    {c.name}
                  </th>
                  <td className={TD}>{c.role}</td>
                  <td className={TD} data-print-phone>
                    {c.phone ? (
                      <>
                        {c.phone.number}
                        {c.phone.label && <Muted>{c.phone.label}</Muted>}
                      </>
                    ) : (
                      t("sheet.notRecorded")
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
    </article>
  );
}

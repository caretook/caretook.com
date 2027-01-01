import type { PrintCurrentRow, PrintSheet } from "./printSheet";
import type { CSSProperties, ReactNode } from "react";
import type { ListPart } from "~/lib/booklet/medicationListStep";
import type { AllergyState } from "~/lib/medications/allergies";
import type { ConditionLike, ConditionState } from "~/lib/profiles/conditions";

import { medicationPrint } from "@caretook/data/i18n";
import { MedicationCard, PrintAllergies, PrintConditions } from "~/components/medications";
import { ContinuedLine } from "~/components/print/ContinuedLine";
import { PaperText } from "~/components/print/PaperText";
import { sheetType } from "~/components/print/sheetType";
import { EmptyState, List } from "~/components/ui";
import { LANDSCAPE_LIST, medicationListLayout, UPRIGHT_LIST } from "~/lib/booklet/medicationListStep";
import { ownWidth, scaleOf, wrappedLines } from "~/lib/booklet/typeStep";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { allergyText } from "~/lib/medications/allergies";
import { conditionText } from "~/lib/profiles/conditions";
import { RECENTLY_STOPPED_DAYS } from "./printSheet";

// The sheet itself: a header that says whose list it is and when it was printed, the allergies and conditions, then
// three tables. Fixed column widths, so the tables fit the page at any width (420 included) and long names wrap
// instead of widening it. Five columns don't fit a phone or a small tablet: on its screen (never on paper) a current
// medication is its card. On paper the list is large, and each sheet it takes is a table of its own, headed again
// (`medicationListStep.ts` says how large and where each sheet ends).

const TABLE = `w-full table-fixed border-collapse text-left text-xs sm:text-sm ${sheetType.table}`;
const TH = `border-base-300 border-b-2 px-1.5 py-1.5 align-bottom font-semibold wrap-break-word hyphens-auto sm:px-2 print:border-b print:border-base-content/55 print:py-0 print:pr-[2mm] print:pb-[1mm] print:pl-0 print:text-base-content/75 ${sheetType.tableHead}`;
const TD =
  "border-base-300 border-b px-1.5 py-1.5 align-top wrap-break-word sm:px-2 print:py-[0.85mm] print:pr-[2mm] print:pl-0";
/** A kind's heading, a row across the table. */
const KIND = `border-base-300 border-b px-1.5 pt-3 pb-1 font-semibold sm:px-2 print:border-base-content/55 print:px-0 print:pt-[1.6mm] print:pb-[0.5mm] print:break-after-avoid ${sheetType.small}`;

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="min-w-0 space-y-1.5 print:space-y-[1mm]" data-print-section={id}>
      <h2 id={id} className={`text-base font-semibold print:break-after-avoid ${sheetType.boxHeading}`}>
        {title}
      </h2>
      {children}
    </section>
  );
}

const Muted = ({ children }: { children: ReactNode }) => (
  <span className="text-base-content/70 font-normal">{children}</span>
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

/** The cells of a medicine's row as text, to work out how high it stands. */
const cellsOf = (row: PrintCurrentRow) => [
  [`${row.title} ${row.form ?? ""}`, row.ingredients].filter(Boolean).join("\n"),
  [row.dose, row.schedule, row.directions].filter(Boolean).join(" · "),
  row.reason ?? "",
  row.prescriber ?? "",
  row.started ?? "",
];

/** How a box's texts stand in one or two columns, each `width` millimeters wide, at a scale: the lines they take, and the first of the second column. */
const boxLayout = (texts: readonly string[], width: number, columns: 1 | 2, scale: number) => {
  const each = texts.map((text) => wrappedLines(text, width, 10 * scale, ownWidth));
  const sum = (lines: readonly number[]) => lines.reduce((total, one) => total + one, 0);
  if (columns === 1 || each.length < 2) return { lines: sum(each), split: undefined };
  const ways = each
    .slice(1)
    .map((_, i) => ({ lines: Math.max(sum(each.slice(0, i + 1)), sum(each.slice(i + 1))), split: i + 1 }));
  return ways.reduce((best, way) => (way.lines < best.lines ? way : best));
};

/** What a next sheet opens with: whose list it is. */
function Continued({ recipient }: { recipient: PrintSheet["recipient"] }) {
  const t = useText(medicationPrint);
  return (
    <ContinuedLine title={t("list.title")}>
      <span className="font-semibold">{recipient.name || t("sheet.notRecorded")}</span>
      {" · "}
      {t("sheet.dateOfBirth")}{" "}
      <span className="font-semibold">{recipient.dateOfBirth ?? t("sheet.notRecorded")}</span>
    </ContinuedLine>
  );
}

const CURRENT_HEADS = ["medication", "how", "for", "prescriber", "started"] as const;

/** A sheet's part of the current medications. `first`: on screen, where one table follows another, it alone has the headings. */
function CurrentTable({
  parts,
  groups,
  columns,
  first,
}: {
  parts: readonly ListPart[];
  groups: PrintSheet["currentGroups"];
  columns: readonly number[];
  first: boolean;
}) {
  const t = useText(medicationPrint);
  return (
    <table className={`${TABLE} max-md:hidden print:table`}>
      <colgroup>
        {columns.map((part, i) => (
          <col key={i} style={{ width: `${part * 100}%` }} />
        ))}
      </colgroup>
      <thead className={first ? undefined : "hidden print:table-header-group"}>
        <tr>
          {CURRENT_HEADS.map((head) => (
            <th key={head} scope="col" className={TH}>
              {t(`list.current.${head}`)}
            </th>
          ))}
        </tr>
      </thead>
      {parts.map(({ group: index, from, to }) => {
        const group = groups[index];
        if (!group) return null;
        return (
          <tbody key={index} data-print-group={group.type ?? "none"}>
            <tr className={from ? "hidden print:table-row" : undefined} data-print-kind="">
              <th scope="colgroup" colSpan={columns.length} className={KIND}>
                {from ? t("list.continued", { title: group.heading }) : group.heading}
              </th>
            </tr>
            {group.rows.slice(from, to).map((m) => (
              <tr key={m.id} className="print:break-inside-avoid" data-print-medication={m.id}>
                <th scope="row" className={`${TD} font-semibold`} data-print-title>
                  <span>
                    <PaperText>{m.title}</PaperText>
                  </span>
                  {m.form && (
                    <>
                      {" "}
                      <Muted>{m.form}</Muted>
                    </>
                  )}
                  {m.ingredients && <Ingredients>{m.ingredients}</Ingredients>}
                </th>
                <td className={TD}>
                  <PaperText>{[m.dose, m.schedule].filter(Boolean).join(" · ")}</PaperText>
                  {m.directions && (
                    <Muted>
                      {" · "}
                      <PaperText>{m.directions}</PaperText>
                    </Muted>
                  )}
                </td>
                <td className={TD}>{m.reason}</td>
                <td className={TD} data-print-prescriber>
                  {m.prescriber}
                </td>
                <td className={TD}>{m.started && <PaperText>{m.started}</PaperText>}</td>
              </tr>
            ))}
          </tbody>
        );
      })}
    </table>
  );
}

/** The list with the allergies and active conditions at its top. `wide`: on the booklet's landscape sheet, not its own upright one. */
export function MedicationSheet({
  sheet,
  groupId,
  allergies,
  conditions,
  wide = false,
}: {
  sheet: PrintSheet;
  groupId: string;
  allergies: AllergyState;
  conditions: ConditionState<ConditionLike>;
  wide?: boolean;
}) {
  const t = useText(medicationPrint);
  const words = useWords();
  const paper = wide ? LANDSCAPE_LIST : UPRIGHT_LIST;
  const allergyTexts =
    allergies.kind === "recorded" ? allergies.allergies.map((a) => allergyText(a, words)) : ["-"];
  const conditionTexts =
    conditions.kind === "recorded" ? conditions.active.map((c) => conditionText(c, words)) : ["-"];
  const allergyBox = (scale: number) => boxLayout(allergyTexts, wide ? 37.5 : 74, wide ? 2 : 1, scale);
  const conditionBox = (scale: number) => boxLayout(conditionTexts, wide ? 62 : 74, wide ? 2 : 1, scale);
  const { step, sheets, tablesApart } = medicationListLayout(
    {
      groups: sheet.currentGroups.map((group) => ({ rows: group.rows.map(cellsOf) })),
      boxLines: (scale) => Math.max(allergyBox(scale).lines, conditionBox(scale).lines),
      tables: [sheet.stopped.length, sheet.contacts.length],
    },
    paper,
  );
  // The boxes can fill the first sheet: the list then starts on the next.
  const listApart = sheets.length > 1 && !sheets[0]?.length;
  const listSheets = listApart ? sheets.slice(1) : sheets;
  const facts = [
    { id: "name", label: t("sheet.name"), value: sheet.recipient.name || t("sheet.notRecorded") },
    {
      id: "dateOfBirth",
      label: t("sheet.dateOfBirth"),
      value: sheet.recipient.dateOfBirth ?? t("sheet.notRecorded"),
    },
    { id: "group", label: t("sheet.careGroup"), value: sheet.groupName },
    { id: "printed", label: t("sheet.printed"), value: sheet.printedOn },
  ];
  return (
    <article
      className={`rounded-box border-base-300 bg-base-100 space-y-5 border p-4 sm:p-6 print:space-y-[3.5mm] print:rounded-none print:border-0 print:p-0 ${sheetType.body}`}
      style={{ "--type": scaleOf(step) } as CSSProperties}
      aria-labelledby="print-title"
      data-print-sheet
      data-type-step={step}
    >
      <header className="space-y-2 print:space-y-[0.8mm]">
        <h1 id="print-title" className={`text-xl font-semibold ${sheetType.title}`}>
          {t("list.title")}
        </h1>
        <dl
          className={`grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm sm:grid-cols-[auto_1fr_auto_1fr] print:flex print:flex-wrap print:gap-x-[4mm] print:gap-y-0 ${sheetType.small}`}
        >
          {facts.map(({ id, label, value }) => (
            <div key={id} className="contents print:flex print:gap-x-[1.2mm]">
              <dt className="print:text-base-content/75 font-semibold print:font-normal">{label}</dt>
              <dd className="print:font-semibold" data-print-field={id}>
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </header>

      <div
        className={`space-y-5 print:grid print:items-start print:gap-x-[8mm] print:space-y-0 ${wide ? "print:grid-cols-[2fr_3fr]" : "print:grid-cols-2"}`}
      >
        <PrintAllergies state={allergies} split={allergyBox(scaleOf(step)).split} />
        <PrintConditions state={conditions} split={conditionBox(scaleOf(step)).split} />
      </div>

      <div className={listApart ? "print:break-before-page" : undefined}>
        {listApart && <Continued recipient={sheet.recipient} />}
        <Section id="print-current" title={t("list.current.title")}>
          {sheet.current.length === 0 ? (
            <EmptyState>{t("list.current.none")}</EmptyState>
          ) : (
            <>
              {sheet.currentGroups.map((group) => (
                <div key={group.type ?? "none"} className="space-y-1 md:hidden print:hidden">
                  <h3 className="text-sm font-semibold">{group.heading}</h3>
                  <List>
                    {group.rows.map((row) => (
                      <CurrentCard key={row.id} row={row} groupId={groupId} />
                    ))}
                  </List>
                </div>
              ))}
              {listSheets.map((parts, n) => (
                <div
                  key={n}
                  className={n ? "print:break-before-page" : undefined}
                  data-print-sheet-part={n + 1}
                >
                  {n > 0 && <Continued recipient={sheet.recipient} />}
                  <CurrentTable
                    parts={parts}
                    groups={sheet.currentGroups}
                    columns={paper.columns}
                    first={n === 0}
                  />
                </div>
              ))}
            </>
          )}
        </Section>
      </div>

      <div className={tablesApart ? "print:break-before-page" : undefined}>
        {tablesApart && <Continued recipient={sheet.recipient} />}
        <div
          className={`space-y-5 print:space-y-[3.5mm] ${wide ? "print:grid print:break-inside-avoid print:grid-cols-2 print:gap-x-[8mm] print:space-y-0" : ""}`}
        >
          <Section id="print-stopped" title={t("list.stopped.title", { count: RECENTLY_STOPPED_DAYS })}>
            {sheet.stopped.length === 0 ? (
              <EmptyState>{t("list.stopped.none", { count: RECENTLY_STOPPED_DAYS })}</EmptyState>
            ) : (
              <table className={TABLE}>
                <colgroup>
                  <col className="w-[34%] print:w-[32%]" />
                  <col className="w-[22%] print:w-[30%]" />
                  <col className="w-[44%] print:w-[38%]" />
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
                        <PaperText>{m.title}</PaperText>
                        {m.ingredients && <Ingredients>{m.ingredients}</Ingredients>}
                      </th>
                      <td className={TD} data-print-when>
                        <PaperText>
                          {t("list.stopped.when", { status: m.statusLabel, date: m.stopped })}
                        </PaperText>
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
                            {c.phone.label && <Muted> {c.phone.label}</Muted>}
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
        </div>
      </div>
    </article>
  );
}

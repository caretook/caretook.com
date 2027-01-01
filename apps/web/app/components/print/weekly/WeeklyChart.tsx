import type { WeeklyDay, WeeklySheet } from "./weeklySheet";
import type { ReactNode } from "react";
import type { WeeklyBlock, WeeklyLine, WeeklyPart } from "./weeklyPaper";

import { labelWords, medicationPrint } from "@caretook/data/i18n";
import { doseStatus } from "@caretook/data/labels/medications";
import { scheduleText } from "@caretook/data/schema";
import { ContinuedLine } from "~/components/print/ContinuedLine";
import { PaperText } from "~/components/print/PaperText";
import { sheetType } from "~/components/print/sheetType";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { amountBeside, weeklyPaper } from "./weeklyPaper";
import { DOSE_MARKS } from "./weeklySheet";

// The weekly sheet itself: a header that says whose chart it is and which
// week, the legend for the marks, then one table: a row per pass and
// medication with G, S and R boxes (given, skipped, refused) and room for
// initials under each day, a line per expected dose for medications every few
// hours (its time printed, or room to write it), and blank rows with room for
// the time for as-needed medications and those whose schedule is unknown. A day
// a dose wasn't on the schedule (a change mid-week) has an empty cell. Fixed
// column widths, so it fits the page at any width. On paper each sheet it takes
// is a table of its own, with the days again (`weeklyPaper.ts` says where each
// ends); on screen they stand as one.

const TABLE = "w-full table-fixed border-collapse text-left text-xs print:text-[10pt] print:leading-[1.15]";
const CELL =
  "border-base-content/40 border px-1 py-1 align-top wrap-break-word max-[22rem]:px-0.5 sm:px-1.5 print:border-base-content/55 print:px-[1.3mm] print:py-[0.65mm]";
const GROUP =
  "bg-base-200 border-base-content/40 border px-1.5 py-1 text-left font-semibold print:border-base-content/55 print:bg-white print:px-[1.3mm] print:py-[0.45mm] print:leading-[1.32] print:font-bold";

/**
 * One mark's box, its letter inside: separate and square, so a photo reads it.
 * `data-week-mark` is the machine letter (G, S, R); the box shows the language's.
 */
const Mark = ({ mark }: { mark: (typeof DOSE_MARKS)[number] }) => {
  const t = useText(medicationPrint);
  return (
    <span
      className="border-base-content grid size-3.5 shrink-0 place-items-center border text-[0.6rem] leading-none font-semibold sm:size-4 print:size-[5mm] print:text-[8pt] print:font-normal"
      data-week-mark={mark.mark}
    >
      {t(`week.marks.${mark.state}`)}
    </span>
  );
};

/** Room to write a time in, after its label; on the narrowest phone under it, or "Hora" runs into the next cell. */
const TimeLine = ({ className = "" }: { className?: string }) => {
  const t = useText(medicationPrint);
  return (
    <span
      className={`text-base-content/70 flex items-end gap-1 text-[0.65rem] leading-none max-[22rem]:flex-wrap max-[22rem]:text-[0.55rem] print:gap-[1mm] print:text-[8pt] ${className}`}
    >
      <span aria-hidden="true">{t("week.time")}</span>
      <span
        className="border-base-content/50 h-4 print:h-[3.4mm] min-w-0 flex-1 max-[22rem]:basis-full border-b border-dotted"
        aria-hidden="true"
      />
    </span>
  );
};

/**
 * A box each for given, skipped and refused, then a line for initials: beside
 * them when there's room, so a printed row stays one line high. With `time`,
 * the dose's time above them ("" for a line to write it on).
 */
const DoseCell = ({ time }: { time?: string }) => (
  <td className={CELL} data-week-cell>
    {time !== undefined &&
      (time ? (
        <span
          className="mb-1 block text-[0.65rem] leading-none font-semibold print:mb-[0.8mm] print:h-[3.4mm] print:text-[9pt]"
          data-week-time
        >
          {time}
        </span>
      ) : (
        <TimeLine className="mb-1.5 print:mb-[0.8mm]" />
      ))}
    <span className="flex flex-wrap items-end gap-0.5 sm:gap-1 print:gap-[1mm]" aria-hidden="true">
      {DOSE_MARKS.map((m) => (
        <Mark key={m.mark} mark={m} />
      ))}
      <span
        className="border-base-content/50 h-4 min-w-6 flex-1 max-[22rem]:min-w-0 max-[22rem]:basis-full print:h-[5mm] print:min-w-[5mm] border-b border-dotted"
        data-week-initials
      />
    </span>
  </td>
);

/** What each mark means, above the table. */
const Legend = () => {
  const t = useText(medicationPrint);
  const words = useWords();
  return (
    <p
      className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-xs print:gap-x-[2.5mm] ${sheetType.small}`}
      data-week-legend
    >
      <span className="font-semibold">{t("week.legend")}</span>
      {DOSE_MARKS.map((m) => (
        <span
          key={m.mark}
          className="flex items-center gap-1 print:gap-[1.5mm]"
          data-week-legend-mark={m.mark}
        >
          <Mark mark={m} />
          <span>{labelWords({ doseStatus }, m.state, words)}</span>
        </span>
      ))}
      <span>{t("week.legendEnd")}</span>
    </p>
  );
};

/** Room to write the time and initials of a dose with no set time. */
const AsNeededCell = () => (
  <td className={CELL} data-week-cell>
    <TimeLine />
    <span className="mt-1.5 flex items-end gap-1 text-[0.65rem] leading-none print:mt-[0.8mm]">
      <span
        className="border-base-content/50 h-4 print:h-[3.4mm] min-w-0 flex-1 border-b border-dotted"
        aria-hidden="true"
      />
    </span>
  </td>
);

/**
 * A name with the places a long word may break marked (soft hyphens, before a syllable): on a phone its column is
 * narrower than "Hydrochlorothiazide", and browsers don't hyphenate a word with a capital by themselves.
 */
const breakable = (name: string) =>
  name.replace(/\p{L}{10,}/gu, (word) =>
    word.replace(
      /(?<=\p{L}{3})(?<![pbtdcgkf](?=[lr])|[ptcs](?=h)|[ptcs]h(?=[lr]))(?=(?:[pbtdcgkf][lr]|[ptcs]h[lr]?|[^aeiouyáéíóú])[aeiouyáéíóú]\p{L})/giu,
      "\u00ad",
    ),
  );

/** Words under a name; `beside`: on paper beside it. */
const Muted = ({ children, beside = false }: { children: ReactNode; beside?: boolean }) => (
  <span
    className={`text-base-content/70 block font-normal print:text-[9pt] ${beside ? "print:inline-block print:before:content-['·_']" : ""}`}
  >
    {children}
  </span>
);

const DayHeads = ({ days }: { days: WeeklyDay[] }) =>
  days.map((d) => (
    <th
      key={d.day}
      scope="col"
      className={`${CELL} text-center font-semibold max-[22rem]:px-0!`}
      data-week-day={d.day}
    >
      <span className="block max-[22rem]:text-[0.7rem] print:font-bold">{d.weekday}</span>
      <span className="block font-normal">{d.date}</span>
    </th>
  ));

/** A group of the chart: its heading, and each medicine's rows with the cells of a row. */
type Group = { key: string; heading: string; blocks: Block[] };
type Block = {
  key: string;
  kind: WeeklyLine;
  title: string;
  /** Under the name: the amount, the limit, the rule. */
  words: string[];
  /** What marks its rows for the tests: `data-week-row` and the like. */
  mark: Record<`data-week-${string}`, string>;
  rows: ReactNode[][];
};

const present = (words: (string | null)[]) => words.filter((word): word is string => !!word);

const groupsOf = (sheet: WeeklySheet, t: ReturnType<typeof useText<"medicationPrint">>, unknown: string) => {
  const blank = (
    key: string,
    mark: string,
    heading: string,
    medications: WeeklySheet["asNeeded"],
  ): Group => ({
    key,
    heading,
    blocks: medications.map((m) => ({
      key: m.medicationId,
      kind: "written",
      title: m.title,
      words: present([m.amount, m.limit]),
      mark: { [mark]: m.medicationId },
      rows: Array.from({ length: m.lines }, () => sheet.days.map((d) => <AsNeededCell key={d.day} />)),
    })),
  });
  const noDose = (key: string) => <td key={key} className={CELL} data-week-no-dose />;
  const groups: Group[] = [
    ...sheet.groups.map((group): Group => ({
      key: group.key,
      heading: group.name ? t("week.pass", { name: group.name, time: group.time }) : group.time,
      blocks: group.rows.map((row) => ({
        key: row.key,
        kind: "dose",
        title: row.title,
        words: present([row.amount]),
        mark: { "data-week-row": row.medicationId },
        rows: [sheet.days.map((d, i) => (row.days[i] ? <DoseCell key={d.day} /> : noDose(d.day)))],
      })),
    })),
    {
      key: "interval",
      heading: t("week.everyFewHours"),
      blocks: sheet.intervals.map((m) => ({
        key: m.key,
        kind: "timed",
        title: m.title,
        words: present([m.amount, m.rule]),
        mark: { "data-week-interval": m.medicationId },
        rows: m.lines.map((line) =>
          sheet.days.map((d, i) => {
            const time = line[i] ?? null;
            return time === null ? noDose(d.day) : <DoseCell key={d.day} time={time} />;
          }),
        ),
      })),
    },
    blank("asNeeded", "data-week-as-needed", t("week.asNeeded"), sheet.asNeeded),
    blank("unknown", "data-week-unknown", unknown, sheet.unknown),
  ];
  return groups.filter((group) => group.blocks.length > 0);
};

/** What is only on a next sheet: on screen, where the tables stand as one, it was said above. */
const PAPER_ONLY = "hidden print:contents";

/** One sheet's part of a group. */
function GroupPart({ group, part }: { group: Group; part: WeeklyPart }) {
  const t = useText(medicationPrint);
  return (
    <tbody data-week-group={group.key}>
      <tr className={`print:break-after-avoid ${part.continued ? "hidden print:table-row" : ""}`}>
        <th scope="colgroup" colSpan={8} className={GROUP} data-week-group-name>
          {part.continued ? t("list.continued", { title: group.heading }) : group.heading}
        </th>
      </tr>
      {part.pieces.flatMap(({ block: index, from, to }) => {
        const block = group.blocks[index];
        if (!block) return [];
        const beside = amountBeside({ kind: block.kind, title: block.title, lines: block.words });
        const name = (
          <>
            <span className="print:hyphens-none" data-week-title>
              <PaperText>{breakable(block.title)}</PaperText>
            </span>{" "}
            {block.words.map((words) => (
              <Muted key={words} beside={beside}>
                <PaperText>{words}</PaperText>
              </Muted>
            ))}
          </>
        );
        return block.rows.slice(from, to).map((cells, i) => (
          <tr key={`${block.key}:${from + i}`} {...block.mark}>
            {i === 0 && (
              <th
                scope="row"
                rowSpan={to - from}
                className={`${CELL} font-semibold ${block.kind === "dose" ? "print:align-middle" : ""}`}
              >
                {from ? <span className={PAPER_ONLY}>{name}</span> : name}
              </th>
            )}
            {cells}
          </tr>
        ));
      })}
    </tbody>
  );
}

export function WeeklyChart({ sheet }: { sheet: WeeklySheet }) {
  const t = useText(medicationPrint);
  const words = useWords();
  const facts = [
    { id: "name", label: t("sheet.name"), value: sheet.recipient.name || t("sheet.notRecorded") },
    {
      id: "dateOfBirth",
      label: t("sheet.dateOfBirth"),
      value: sheet.recipient.dateOfBirth ?? t("sheet.notRecorded"),
    },
    { id: "group", label: t("sheet.careGroup"), value: sheet.groupName },
  ];
  const groups = groupsOf(sheet, t, scheduleText({ type: "unknown" }, [], null, words));
  const title = `${t("week.title")} ${t("week.of", { week: sheet.label })}`;
  const whose = sheet.recipient.name || t("sheet.notRecorded");
  const sheets = weeklyPaper(
    groups.map((group) =>
      group.blocks.map((block): WeeklyBlock => ({
        kind: block.kind,
        rows: block.rows.length,
        title: block.title,
        lines: block.words,
      })),
    ),
    facts.map(({ label, value }) => `${label} ${value}`).join("   "),
    `${t("list.continued", { title })} · ${whose}`,
  );
  return (
    <article
      className="rounded-box border-base-300 bg-base-100 space-y-4 border p-4 sm:p-6 print:space-y-[2.5mm] print:rounded-none print:border-0 print:p-0"
      aria-labelledby="week-title"
      data-print-sheet
      data-week-sheet
    >
      <header className="space-y-2 print:space-y-[0.8mm]">
        <h1 id="week-title" className={`text-xl font-semibold ${sheetType.title}`}>
          {t("week.title")} <span className="font-normal">{t("week.of", { week: sheet.label })}</span>
        </h1>
        <dl
          className={`grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm sm:grid-cols-[auto_1fr_auto_1fr_auto_1fr] print:flex print:flex-wrap print:gap-x-[4mm] print:gap-y-0 ${sheetType.small}`}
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

      {groups.length === 0 ? (
        <p className={`text-base-content/70 text-sm ${sheetType.body}`}>{t("week.none")}</p>
      ) : (
        <>
          <Legend />
          <div>
            {sheets.map((parts, n) => (
              <div key={n} className={n ? "-mt-px print:mt-0 print:break-before-page" : undefined}>
                {n > 0 && <ContinuedLine title={title}>{whose}</ContinuedLine>}
                <table className={TABLE} data-week-table>
                  {n === sheets.length - 1 && (
                    <caption className="text-base-content/70 caption-bottom pt-1.5 text-left text-xs print:pt-[1mm] print:text-[8.5pt]">
                      {t("week.caption", { date: sheet.printedOn })}
                    </caption>
                  )}
                  <colgroup>
                    {/* On a phone, room for "Medicamento" whole; on the narrowest, for "dom" too. */}
                    <col className="w-[26%] max-[22rem]:w-[32%] sm:w-[23%] print:w-[23%]" />
                    {sheet.days.map((d) => (
                      <col
                        key={d.day}
                        className="w-[10.57%] max-[22rem]:w-[9.71%] sm:w-[11%] print:w-[11%]"
                      />
                    ))}
                  </colgroup>
                  <thead className={n ? "hidden print:table-header-group" : undefined}>
                    <tr>
                      <th scope="col" className={`${CELL} font-semibold print:align-middle`}>
                        {t("week.medication")}
                      </th>
                      <DayHeads days={sheet.days} />
                    </tr>
                  </thead>
                  {parts.map((part) => {
                    const group = groups[part.group];
                    return group && <GroupPart key={group.key} group={group} part={part} />;
                  })}
                </table>
              </div>
            ))}
          </div>
        </>
      )}
    </article>
  );
}

import type { PrintedTimeline, VitalType } from "@caretook/data/schema";
import type {
  SheetBlock,
  SheetCheckIn as CheckIn,
  SheetLabelName,
  SheetRect,
  SheetSide,
} from "~/lib/booklet/sheetMap";
import type { SheetName } from "~/lib/booklet/sheetNames";
import type { SheetPerson } from "~/lib/booklet/sheetPeople";

import { bookletLogs } from "@caretook/data/i18n";
import { UNIT_LABEL } from "@caretook/data/schema";
import { useText } from "~/lib/i18n/useText";
import { NAME_TYPE } from "./useSheetNames";
import {
  FillSquare,
  inUnits,
  place,
  SHEET_MARGIN,
  SheetLabel,
  SQUARE,
  typeInUnits,
  typeUnits,
  WriteBox,
} from "./WriteIn";

// One check-in of the Timeline sheet, drawn to the unit from the sheet's map (`lib/booklet/sheetMap.ts`) and nothing
// else: on the sheet, and as the small picture on the page that chooses what the sheet shows.

const LINE = "border-base-content/25";
const TINT = "bg-base-content/5 [print-color-adjust:exact]";

/** A strip, or a line, of the sheet: `className` is its borders and tint. */
const Strip = ({ className, ...at }: SheetRect & { className: string }) => (
  <div className={`absolute box-border ${className}`} style={place(at)} aria-hidden="true" />
);

/** What parts two fields of digits: a slash, a colon, a point. */
export const Between = ({ x, y, children }: { x: number; y: number; children: string }) => (
  <span
    className="text-base-content/40 absolute text-center"
    style={{ ...place({ x: x - 10, y, width: 30 }), fontSize: typeInUnits(13, true), lineHeight: 1.15 }}
    aria-hidden="true"
  >
    {children}
  </span>
);

/** What each square of a field says over itself, by the last part of its id. */
type Options = Record<string, string | undefined>;

const PAIN: Options = Object.fromEntries(Array.from({ length: 11 }, (_, n) => [String(n), String(n)]));

/** The words over the squares, by field. */
function useOver(people: readonly SheetPerson[]): Record<string, Options> {
  const t = useText(bookletLogs);
  const byPlace: Options = Object.fromEntries(people.map((one, i) => [String(i + 1), one.initials]));
  return {
    half: { am: t("timeline.am"), pm: t("timeline.pm") },
    by: byPlace,
    from: byPlace,
    to: byPlace,
    pain: PAIN,
    sleepHalf: { sleepHalf: "+ ½" },
    bowel: { bowel: t("timeline.bowelHad") },
    amount: {
      none: t("timeline.amounts.none"),
      quarter: "¼",
      half: "½",
      most: "¾",
      all: t("timeline.amounts.all"),
    },
  };
}

/** How far the words over a square may reach past its sides: less where another stands close. */
const REACH = 12;
const REACH_ALONE: Record<string, number> = { bowel: 17 };

/** The map's boxes of one block. `from`: where the block starts on the page. */
export function SheetBoxes({
  sheet,
  block,
  from,
  people,
}: {
  sheet: SheetSide;
  block: SheetBlock;
  from: { x: number; y: number };
  people: readonly SheetPerson[];
}) {
  const over = useOver(people);
  return sheet.boxes
    .filter((box) => box.block === block)
    .map((box) => {
      const rect = { ...box.rect, x: box.rect.x - from.x, y: box.rect.y - from.y };
      if (box.kind === "digit")
        return (
          <WriteBox key={box.id} style={{ position: "absolute", ...place(rect) }} data-sheet-box={box.id} />
        );
      const word = over[box.field]?.[box.id.split(".").at(-1)!];
      const reach = REACH_ALONE[box.field] ?? REACH;
      return (
        <span key={box.id}>
          <FillSquare style={{ position: "absolute", ...place(rect) }} data-sheet-box={box.id} />
          {word ? (
            <SheetLabel
              x={rect.x - reach}
              y={rect.y - 19.35}
              width={SQUARE + 2 * reach}
              size={6}
              bold={false}
              align="text-center"
            >
              {word}
            </SheetLabel>
          ) : null}
        </span>
      );
    });
}

type Look = Omit<Parameters<typeof SheetLabel>[0], "x" | "y" | "width" | "children">;
const HEADING: Look = { size: 7.5, ink: true };
const LOOKS: Partial<Record<SheetLabelName, Look>> = {
  symptoms: HEADING,
  vitals: HEADING,
  nutrition: HEADING,
  pain: { size: 7.5, bold: false, ink: true },
  void: { size: 7, ink: true, align: "text-right" },
};

/** A label's words, and the small ones after them. */
function useLabels(): Record<SheetLabelName, readonly [words: string, hint?: string]> {
  const t = useText(bookletLogs);
  return {
    date: [t("timeline.date"), t("timeline.dateHint")],
    time: [t("timeline.time")],
    writtenBy: [t("timeline.writtenBy")],
    symptoms: [t("timeline.symptoms")],
    pain: [t("timeline.pain")],
    otherSymptom: [t("timeline.otherSymptom")],
    vitals: [t("timeline.vitals")],
    bloodPressure: [t("timeline.bloodPressure"), t("timeline.bloodPressureHint")],
    heartRate: [t("timeline.heartRate")],
    temperature: [t("timeline.temperature")],
    spo2: [t("timeline.oxygen")],
    respiratoryRate: [t("timeline.breathing")],
    weight: [t("timeline.weight")],
    bloodGlucose: [t("timeline.glucose")],
    bowelMovement: [t("timeline.bowel")],
    urineOutput: [t("timeline.urine")],
    sleep: [t("timeline.sleep"), t("timeline.sleepHint")],
    otherVital: [t("timeline.other"), t("timeline.otherHint")],
    nutrition: [t("timeline.nutrition")],
    food: [t("timeline.food")],
    amount: [t("timeline.amount")],
    calories: [t("timeline.calories"), t("timeline.caloriesHint")],
    moreNotes: [t("timeline.moreNotes")],
    notes: [t("timeline.notes")],
    void: [t("timeline.void")],
  };
}

/** What stands beside a vital's digits: the unit printed, or the one it always has. */
function useUnits(vitals: PrintedTimeline["vitals"]) {
  const t = useText(bookletLogs);
  const fixed: Partial<Record<VitalType, string>> = {
    heartRate: t("timeline.perMinute.heart"),
    spo2: "%",
    respiratoryRate: t("timeline.perMinute.breaths"),
    bowelMovement: t("timeline.bowelType"),
  };
  const labels: Record<string, string> = UNIT_LABEL;
  const printed = new Map(vitals.map(({ type, unit }) => [type, unit && labels[unit]]));
  return (type: VitalType) => printed.get(type) ?? fixed[type];
}

export function SheetCheckIn({
  sheet,
  checkIn,
  needed = false,
  top,
  names,
  vitals,
  people,
}: {
  sheet: SheetSide;
  checkIn: CheckIn;
  /** Its date says it is needed: a side's first. */
  needed?: boolean;
  /** From the top of what it stands in, in units. */
  top: number;
  /** The symptoms' names, as they print. */
  names: readonly SheetName[];
  vitals: PrintedTimeline["vitals"];
  people: readonly SheetPerson[];
}) {
  const t = useText(bookletLogs);
  const labels = useLabels();
  const unitOf = useUnits(vitals);
  const { block, rect } = checkIn;
  const from = { x: SHEET_MARGIN, y: rect.y };
  const inside = <T extends { x: number; y: number }>(one: T): T => ({
    ...one,
    x: one.x - from.x,
    y: one.y - from.y,
  });
  const strips = sheet.rows
    .filter((row) => row.block === block && row.row !== "when" && row.row !== "void")
    .map((row) => inside(row.rect));
  const foot = rect.height - 2;
  return (
    <div
      className="border-base-content/55 absolute box-border border"
      style={place({ x: 0, y: top, width: rect.width, height: rect.height })}
      data-timeline-checkin={block}
    >
      {/* Inside the border, so its places are a border's width from the block's own corner. */}
      <div className="absolute" style={{ left: inUnits(-2), top: inUnits(-2) }}>
        <Strip
          x={2}
          y={2}
          width={332.59}
          height={foot - 2}
          className={`${TINT} border-base-content/55 border-r`}
        />
        {strips.map((strip) =>
          // The last one ends at the block's own border.
          strip.y + strip.height < foot - 1 ? (
            <Strip key={strip.y} {...strip} className={`${LINE} border-b`} />
          ) : null,
        )}
        <Strip x={1555.2} y={2} width={2} height={foot - 2} className="border-base-content/55 border-l" />
        <Strip
          x={1733.34}
          y={2}
          width={184.66}
          height={52.91}
          className={`${TINT} ${LINE} border-b border-l`}
        />

        {checkIn.labels.map(inside).map(({ name, x, y, width }) => {
          const [words, hint] = labels[name];
          return (
            <SheetLabel
              key={name}
              x={x}
              y={y}
              width={width}
              hint={hint}
              needed={needed && name === "date" ? t("timeline.needed") : undefined}
              {...LOOKS[name]}
            >
              {words}
            </SheetLabel>
          );
        })}
        {checkIn.signs.map(inside).map(({ sign, x, y }) => (
          <Between key={`${x} ${y}`} x={x} y={y}>
            {sign}
          </Between>
        ))}
        {checkIn.names.map(inside).map((at, n) => (
          <span
            key={n}
            className="absolute flex flex-col justify-center whitespace-pre"
            // As close as two lines of two symptoms, one under the other, stand without touching.
            style={{ ...place(at), fontSize: typeInUnits(NAME_TYPE), lineHeight: inUnits(at.height / 2) }}
          >
            <span data-sheet-symptom={n + 1}>
              {names[n]?.map((line, i) => (
                <span key={i} className="block">
                  {line}
                </span>
              ))}
            </span>
          </span>
        ))}
        {checkIn.units.map(inside).map(({ type, x, y, width }) =>
          type === "bowelMovement" ? (
            // Two lines, the lower one where a unit stands.
            <span
              key={type}
              className="text-base-content/75 absolute"
              style={{
                ...place({ x, y: y - typeUnits(7), width }),
                fontSize: typeInUnits(7),
                lineHeight: 1,
              }}
              data-sheet-label=""
            >
              {unitOf(type)
                ?.split(" ")
                .map((word) => (
                  <span key={word} className="block whitespace-nowrap">
                    {word}
                  </span>
                ))}
            </span>
          ) : (
            <SheetLabel key={type} x={x} y={y} width={width} size={7} bold={false}>
              <span data-timeline-unit={type}>{unitOf(type)}</span>
            </SheetLabel>
          ),
        )}
        {checkIn.words.map(({ name, rect: at }) =>
          name === "moreNotes" ? null : (
            <WriteBox
              key={name}
              style={{ position: "absolute", ...place(inside(at)) }}
              data-sheet-words={name}
            />
          ),
        )}
        <SheetBoxes sheet={sheet} block={block} from={from} people={people} />
      </div>
    </div>
  );
}

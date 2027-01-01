import type { SheetCode } from "./SheetFrame";
import type { SheetPerson } from "~/lib/booklet/sheetPeople";
import type { SheetSymptom } from "~/lib/booklet/sheetSymptoms";
import type { SheetBlock, SheetBox, SheetRect, SheetSideName } from "~/lib/booklet/sheetMap";

import { bookletLogs } from "@caretook/data/i18n";
import { sheetSide } from "~/lib/booklet/sheetMap";
import { RichText } from "~/lib/i18n/RichText";
import { useText } from "~/lib/i18n/useText";
import { SheetFoot, SheetFrame, SheetHead } from "./SheetFrame";
import {
  FillSquare,
  inUnits,
  NewTodoBoxes,
  place,
  SHEET_MARGIN,
  SHEET_WIDTH,
  SheetLabel,
  SQUARE,
  typeInUnits,
  WriteBox,
} from "./WriteIn";

// One side of the Timeline sheet, drawn to the unit: every square and digit's box stands where the sheet's map has
// it, so that a photo of a filled one can be read; the boxes for words and the labels stand where the drawing has
// them. A place here is in the map's units: on the page for a side's own parts, from a check-in's top inside one.

/** A check-in's block. */
const BLOCK = { width: SHEET_WIDTH, height: 278.19 };

/** A strip, or a line, of the sheet: `className` is its borders and tint. */
const Strip = ({ className, ...at }: SheetRect & { className: string }) => (
  <div className={`absolute box-border ${className}`} style={place(at)} aria-hidden="true" />
);
const LINE = "border-base-content/25";
const TINT = "bg-base-content/5 [print-color-adjust:exact]";

/** What parts two fields of digits: a slash, a colon, a point. */
const Between = ({ x, y, children }: { x: number; y: number; children: string }) => (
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

/** The map's boxes of one block. `over`: the words over the squares, by field. */
function Boxes({
  side,
  block,
  top,
  over,
}: {
  side: SheetSideName;
  block: SheetBlock;
  /** Where the block starts on the page. */
  top: { x: number; y: number };
  over: Record<string, Options>;
}) {
  return sheetSide(side)
    .boxes.filter((box) => box.block === block)
    .map((box: SheetBox) => {
      const rect = { ...box.rect, x: box.rect.x - top.x, y: box.rect.y - top.y };
      if (box.kind === "digit")
        return (
          <WriteBox key={box.id} style={{ position: "absolute", ...place(rect) }} data-sheet-box={box.id} />
        );
      const word = over[box.field]?.[box.id.split(".").at(-1)!];
      return (
        <span key={box.id}>
          <FillSquare style={{ position: "absolute", ...place(rect) }} data-sheet-box={box.id} />
          {word ? (
            <SheetLabel
              x={rect.x - 12}
              y={rect.y - 19.35}
              width={SQUARE + 24}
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

const PAIN: Options = Object.fromEntries(Array.from({ length: 11 }, (_, n) => [String(n), String(n)]));

export function TimelineSide({
  side,
  title,
  headingId,
  symptoms,
  people,
  unit,
  code,
  now,
}: {
  side: SheetSideName;
  title: string;
  headingId: string;
  /** The names beside a check-in's four symptom squares. */
  symptoms: readonly SheetSymptom[];
  people: readonly SheetPerson[];
  /** The temperature's, as printed: "°F". */
  unit: string;
  /** What this print is scanned by; null on a page not printed by its button. */
  code: SheetCode | null;
  now: Date;
}) {
  const t = useText(bookletLogs);
  const byPlace: Options = Object.fromEntries(people.map((one, i) => [String(i + 1), one.initials]));
  const half: Options = { am: t("timeline.am"), pm: t("timeline.pm") };
  const over = {
    half,
    by: byPlace,
    from: byPlace,
    to: byPlace,
    pain: PAIN,
    sleepHalf: { sleepHalf: "+ ½" },
    amount: {
      none: t("timeline.amounts.none"),
      quarter: "¼",
      half: "½",
      most: "¾",
      all: t("timeline.amounts.all"),
    },
  };
  const checkIns = [
    ...new Map(
      sheetSide(side).rows.map(({ block, row, rect }) => [block, { block, row, top: rect.y - 2 }]),
    ).values(),
  ].filter(({ block }) => block !== "handoff");

  return (
    <SheetFrame
      side={side}
      suffix={side === "back" ? "-B" : ""}
      words={t(side === "front" ? "sheet.front" : "sheet.back")}
      code={code}
      data-timeline-side={side}
    >
      <SheetHead
        title={title}
        headingId={side === "front" ? headingId : undefined}
        after={
          side === "back" ? (
            <span className="font-normal" data-timeline-back="">
              {" "}
              · {t("timeline.back")}
            </span>
          ) : null
        }
        guide={
          side === "front"
            ? [
                <RichText
                  key="row"
                  of={bookletLogs}
                  k="timeline.guide.front"
                  parts={{ strong: <strong /> }}
                />,
                t("timeline.guide.mistake"),
              ]
            : [`${t("timeline.guide.back")} ${t("timeline.guide.mistake")}`]
        }
        now={now}
      />

      {checkIns.map(({ block, top }, i) => (
        <div
          key={block}
          className="border-base-content/55 absolute box-border border"
          style={place({ x: 0, y: top - SHEET_MARGIN, ...BLOCK })}
          data-timeline-checkin={block}
        >
          {/* Inside the border, so its places are a border's width from the block's own corner. */}
          <div className="absolute" style={{ left: inUnits(-2), top: inUnits(-2) }}>
            <Strip
              x={2}
              y={2}
              width={332.59}
              height={274.16}
              className={`${TINT} border-base-content/55 border-r`}
            />
            <Strip x={334.59} y={2} width={1220.59} height={104.31} className={`${LINE} border-b`} />
            <Strip x={334.59} y={106.31} width={1220.59} height={86.16} className={`${LINE} border-b`} />
            <Strip x={1555.2} y={2} width={2} height={274.16} className="border-base-content/55 border-l" />
            <Strip
              x={1733.34}
              y={2}
              width={184.66}
              height={52.91}
              className={`${TINT} ${LINE} border-b border-l`}
            />

            <SheetLabel
              x={18.6}
              y={7.5}
              width={312}
              hint={t("timeline.dateHint")}
              needed={i === 0 ? t("timeline.needed") : undefined}
            >
              {t("timeline.date")}
            </SheetLabel>
            <Between x={113.3} y={34.9}>
              /
            </Between>
            <SheetLabel x={18.6} y={89.9} width={200}>
              {t("timeline.time")}
            </SheetLabel>
            <Between x={114.3} y={117.3}>
              :
            </Between>
            <SheetLabel x={18.6} y={196} width={100}>
              {t("timeline.writtenBy")}
            </SheetLabel>

            <SheetLabel x={348.2} y={9.8} width={114} size={7.5} ink>
              {t("timeline.symptoms")}
            </SheetLabel>
            {sheetSide(side)
              .boxes.filter((box) => box.block === block && box.field === "symptom")
              .map((box, n) => (
                <span
                  key={box.id}
                  className="absolute flex items-center"
                  style={{
                    ...place({
                      x: box.rect.x - SHEET_MARGIN + 39.3,
                      y: box.rect.y - top - 8,
                      width: 128,
                      height: SQUARE + 16,
                    }),
                    fontSize: typeInUnits(7),
                    // Lower, the cut under the second line takes the tails off its letters.
                    lineHeight: 1.18,
                  }}
                >
                  <span className="line-clamp-2 wrap-anywhere" data-sheet-symptom={n + 1}>
                    {symptoms[n]?.name}
                  </span>
                </span>
              ))}
            <SheetLabel x={463.1} y={68.5} width={60} size={7.5} bold={false} ink>
              {t("timeline.pain")}
            </SheetLabel>
            <SheetLabel x={1178.1} y={20.7} width={362}>
              {t("timeline.otherSymptom")}
            </SheetLabel>
            <WriteBox
              style={{ position: "absolute", ...place({ x: 1178.1, y: 40.1, width: 362, height: 56.7 }) }}
              data-sheet-words="otherSymptom"
            />

            <SheetLabel x={348.2} y={114.1} width={114} size={7.5} ink>
              {t("timeline.vitals")}
            </SheetLabel>
            <SheetLabel x={463.1} y={105.3} width={305} hint={t("timeline.bloodPressureHint")}>
              {t("timeline.bloodPressure")}
            </SheetLabel>
            <Between x={606.9} y={132.7}>
              /
            </Between>
            <SheetLabel x={775.8} y={105.3} width={225}>
              {t("timeline.temperature")}
            </SheetLabel>
            <Between x={920.5} y={132.7}>
              .
            </Between>
            <SheetLabel x={981.3} y={159.4} width={28} size={7} bold={false}>
              <span data-timeline-unit="">{unit}</span>
            </SheetLabel>
            <SheetLabel x={1013.1} y={105.3} width={165}>
              {t("timeline.oxygen")}
            </SheetLabel>
            <SheetLabel x={1157.3} y={159.4} width={24} size={7} bold={false}>
              %
            </SheetLabel>
            <SheetLabel x={1189.6} y={105.3} width={142} hint={t("timeline.sleepHint")}>
              {t("timeline.sleep")}
            </SheetLabel>
            <SheetLabel x={1336.2} y={105.3} width={204} hint={t("timeline.otherHint")}>
              {t("timeline.other")}
            </SheetLabel>
            <WriteBox
              style={{ position: "absolute", ...place({ x: 1336.2, y: 124.7, width: 203.9, height: 56.7 }) }}
              data-sheet-words="otherVital"
            />

            <SheetLabel x={348.2} y={200.3} width={114} size={7.5} ink>
              {t("timeline.nutrition")}
            </SheetLabel>
            <SheetLabel x={463.1} y={191} width={620}>
              {t("timeline.food")}
            </SheetLabel>
            <WriteBox
              style={{ position: "absolute", ...place({ x: 463.1, y: 210.4, width: 622.3, height: 56.7 }) }}
              data-sheet-words="food"
            />
            <SheetLabel x={1105} y={200.1} width={240}>
              {t("timeline.amount")}
            </SheetLabel>
            <SheetLabel x={1351.3} y={191} width={200} hint={t("timeline.caloriesHint")}>
              {t("timeline.calories")}
            </SheetLabel>

            <SheetLabel x={1570.8} y={15.5} width={155}>
              {t("timeline.notes")}
            </SheetLabel>
            <SheetLabel x={1738} y={16.4} width={127} size={7} ink align="text-right">
              {t("timeline.void")}
            </SheetLabel>
            <Boxes side={side} block={block} top={{ x: SHEET_MARGIN, y: top }} over={over} />
          </div>
        </div>
      ))}

      {side === "front" ? (
        <>
          <div
            className="border-base-content/55 absolute box-border border"
            style={place({ x: 0, y: 1009, width: 990.2, height: 272.1 })}
            data-timeline-handoff=""
          >
            <div className="absolute" style={{ left: inUnits(-2), top: inUnits(-2) }}>
              <SheetLabel x={17.1} y={11.1} width={500} size={8} ink>
                {t("timeline.handoff.title")}
              </SheetLabel>
              <SheetLabel x={17.1} y={36.3} width={220} hint={t("timeline.dateHint")}>
                {t("timeline.date")}
              </SheetLabel>
              <Between x={111.8} y={63.7}>
                /
              </Between>
              <SheetLabel x={240.7} y={36.3} width={200}>
                {t("timeline.time")}
              </SheetLabel>
              <Between x={336.3} y={63.7}>
                :
              </Between>
              <SheetLabel x={17.1} y={142.8} width={75}>
                {t("timeline.handoff.from")}
              </SheetLabel>
              <SheetLabel x={17.1} y={199.4} width={75}>
                {t("timeline.handoff.to")}
              </SheetLabel>
              <SheetLabel x={576.4} y={36.3} width={397}>
                {t("timeline.handoff.next")}
              </SheetLabel>
              <WriteBox
                style={{ position: "absolute", ...place({ x: 576.4, y: 55.7, width: 396.7, height: 207.8 }) }}
                data-sheet-words="next"
              />
              <Boxes side={side} block="handoff" top={{ x: SHEET_MARGIN, y: 1105 }} over={over} />
            </div>
          </div>
          <div
            className="border-base-content/55 absolute box-border border"
            style={place({ x: 995.5, y: 1009, width: 924.5, height: 272.1 })}
          >
            <SheetLabel x={15.1} y={9.1} width={800} size={8} ink>
              {t("newTodos.title")}
              <span className="text-base-content/75 font-normal" style={{ fontSize: typeInUnits(7) }}>
                {" "}
                · {t("newTodos.hint")}
              </span>
            </SheetLabel>
            <div className="absolute" style={place({ x: 15.1, y: 37.3, width: 890.4 })}>
              <NewTodoBoxes small />
            </div>
          </div>
        </>
      ) : null}

      <SheetFoot label={t("timeline.writtenByLegend")} people={people}>
        {t("timeline.painScale")}
      </SheetFoot>
    </SheetFrame>
  );
}

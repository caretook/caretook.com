import type { ReactNode } from "react";
import type { SheetPerson } from "~/lib/booklet/sheetPeople";
import type { SheetBlock, SheetBox, SheetRect, SheetSideName } from "~/lib/booklet/sheetMap";

import { bookletLogs } from "@caretook/data/i18n";
import { sheetSide } from "~/lib/booklet/sheetMap";
import { useGroup } from "~/lib/app-shell/group";
import { RichText } from "~/lib/i18n/RichText";
import { useText } from "~/lib/i18n/useText";
import { useSheetOwner } from "./BookletPageHeader";
import {
  FillSquare,
  inUnits,
  NewTodoBoxes,
  PeopleLegend,
  SHEET_UNIT,
  SQUARE,
  typeInUnits,
  WriteBox,
} from "./WriteIn";

// One side of the Timeline sheet, drawn to the unit: every square and digit's box stands where the sheet's map has
// it, so that a photo of a filled one can be read; the boxes for words and the labels stand where the drawing has
// them. A place here is in the map's units: on the page for a side's own parts, from a check-in's top inside one.

/** The sheet begins at the paper's margins. */
const MARGIN = 96;
const WIDTH = 1920;
/** To under the legend, which leaves the foot's room on the shorter paper, A4. */
const HEIGHT = 1376;
/** A check-in's block. */
const BLOCK = { width: WIDTH, height: 278.19 };

type Place = Omit<SheetRect, "height"> & { height?: number };
const place = ({ x, y, width, height }: Place) => ({
  left: inUnits(x),
  top: inUnits(y),
  width: inUnits(width),
  ...(height === undefined ? {} : { height: inUnits(height) }),
});

/** A strip, or a line, of the sheet: `className` is its borders and tint. */
const Strip = ({ className, ...at }: SheetRect & { className: string }) => (
  <div className={`absolute box-border ${className}`} style={place(at)} aria-hidden="true" />
);
const LINE = "border-base-content/25";
const TINT = "bg-base-content/5 [print-color-adjust:exact]";

/** Words on one line, in the room they have: `hint` follows in small, `needed` in bold. */
function Label({
  x,
  y,
  width,
  size = 6.5,
  bold = true,
  ink = false,
  align = "",
  hint,
  needed,
  children,
}: {
  x: number;
  y: number;
  width: number;
  size?: number;
  bold?: boolean;
  /** In black, not grey. */
  ink?: boolean;
  align?: "" | "text-center" | "text-right";
  hint?: string;
  needed?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={`absolute whitespace-nowrap ${bold ? "font-semibold" : ""} ${ink ? "" : "text-base-content/75"} ${align}`}
      style={{ ...place({ x, y, width }), fontSize: typeInUnits(size), lineHeight: 1.15 }}
      data-sheet-label=""
    >
      {children}
      {hint ? (
        <span className="font-normal" style={{ fontSize: typeInUnits(6) }}>
          {" "}
          {hint}
        </span>
      ) : null}
      {needed ? <span className="text-base-content"> · {needed}</span> : null}
    </span>
  );
}

/** What parts two fields of digits: a slash, a colon, a point. */
const Between = ({ x, y, children }: { x: number; y: number; children: string }) => (
  <span
    className="text-base-content/40 absolute text-center"
    style={{ ...place({ x: x - 10, y, width: 30 }), fontSize: typeInUnits(13), lineHeight: 1.15 }}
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
            <Label
              x={rect.x - 12}
              y={rect.y - 19.35}
              width={SQUARE + 24}
              size={6}
              bold={false}
              align="text-center"
            >
              {word}
            </Label>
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
  now,
}: {
  side: SheetSideName;
  title: string;
  headingId: string;
  /** The names beside a check-in's four symptom squares. */
  symptoms: readonly string[];
  people: readonly SheetPerson[];
  /** The temperature's, as printed: "°F". */
  unit: string;
  now: Date;
}) {
  const t = useText(bookletLogs);
  const group = useGroup();
  const { name, printed } = useSheetOwner(now);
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
  const Title = side === "front" ? "h2" : "h3";

  return (
    <section
      className="relative print:mx-auto print:break-inside-avoid"
      style={{ ...SHEET_UNIT, width: inUnits(WIDTH), height: inUnits(HEIGHT) }}
      data-timeline-side={side}
    >
      <header data-booklet-header="">
        <Title
          id={side === "front" ? headingId : undefined}
          className="absolute font-semibold whitespace-nowrap"
          style={{ ...place({ x: 0, y: -2, width: WIDTH }), fontSize: typeInUnits(14), lineHeight: 1.15 }}
        >
          <span data-booklet-field="title">{title}</span>
          {side === "back" ? (
            <span className="font-normal" data-timeline-back="">
              {" "}
              · {t("timeline.back")}
            </span>
          ) : null}
        </Title>
        <Label x={0} y={47.1} width={WIDTH} size={8.5} bold={false} ink>
          <span className="font-semibold" data-booklet-field="recipient">
            {name}
          </span>
          {" · "}
          <span data-booklet-field="group">{group.name}</span>
          {" · "}
          <span data-booklet-field="printed">{printed}</span>
        </Label>
      </header>
      {side === "front" ? (
        <>
          <Label x={0} y={82.2} width={WIDTH} size={8} bold={false} ink>
            <RichText of={bookletLogs} k="timeline.guide.front" parts={{ strong: <strong /> }} />
          </Label>
          <Label x={0} y={109.9} width={WIDTH} size={8} bold={false} ink>
            {t("timeline.guide.mistake")}
          </Label>
        </>
      ) : (
        <Label x={0} y={82.2} width={WIDTH} size={8} bold={false} ink>
          {t("timeline.guide.back")} {t("timeline.guide.mistake")}
        </Label>
      )}

      {checkIns.map(({ block, top }, i) => (
        <div
          key={block}
          className="border-base-content/55 absolute box-border border"
          style={place({ x: 0, y: top - MARGIN, ...BLOCK })}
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

            <Label
              x={18.6}
              y={7.5}
              width={312}
              hint={t("timeline.dateHint")}
              needed={i === 0 ? t("timeline.needed") : undefined}
            >
              {t("timeline.date")}
            </Label>
            <Between x={113.3} y={34.9}>
              /
            </Between>
            <Label x={18.6} y={89.9} width={200}>
              {t("timeline.time")}
            </Label>
            <Between x={114.3} y={117.3}>
              :
            </Between>
            <Label x={18.6} y={196} width={100}>
              {t("timeline.writtenBy")}
            </Label>

            <Label x={348.2} y={9.8} width={114} size={7.5} ink>
              {t("timeline.symptoms")}
            </Label>
            {sheetSide(side)
              .boxes.filter((box) => box.block === block && box.field === "symptom")
              .map((box, n) => (
                <span
                  key={box.id}
                  className="absolute flex items-center"
                  style={{
                    ...place({
                      x: box.rect.x - MARGIN + 39.3,
                      y: box.rect.y - top - 8,
                      width: 128,
                      height: SQUARE + 16,
                    }),
                    fontSize: typeInUnits(7),
                    lineHeight: 1.05,
                  }}
                >
                  <span className="line-clamp-2 pb-px wrap-anywhere" data-sheet-symptom={n + 1}>
                    {symptoms[n]}
                  </span>
                </span>
              ))}
            <Label x={463.1} y={68.5} width={60} size={7.5} bold={false} ink>
              {t("timeline.pain")}
            </Label>
            <Label x={1178.1} y={20.7} width={362}>
              {t("timeline.otherSymptom")}
            </Label>
            <WriteBox
              style={{ position: "absolute", ...place({ x: 1178.1, y: 40.1, width: 362, height: 56.7 }) }}
              data-sheet-words="otherSymptom"
            />

            <Label x={348.2} y={114.1} width={114} size={7.5} ink>
              {t("timeline.vitals")}
            </Label>
            <Label x={463.1} y={105.3} width={305} hint={t("timeline.bloodPressureHint")}>
              {t("timeline.bloodPressure")}
            </Label>
            <Between x={606.9} y={132.7}>
              /
            </Between>
            <Label x={775.8} y={105.3} width={225}>
              {t("timeline.temperature")}
            </Label>
            <Between x={920.5} y={132.7}>
              .
            </Between>
            <Label x={981.3} y={159.4} width={28} size={7} bold={false}>
              <span data-timeline-unit="">{unit}</span>
            </Label>
            <Label x={1013.1} y={105.3} width={165}>
              {t("timeline.oxygen")}
            </Label>
            <Label x={1157.3} y={159.4} width={24} size={7} bold={false}>
              %
            </Label>
            <Label x={1189.6} y={105.3} width={142} hint={t("timeline.sleepHint")}>
              {t("timeline.sleep")}
            </Label>
            <Label x={1336.2} y={105.3} width={204} hint={t("timeline.otherHint")}>
              {t("timeline.other")}
            </Label>
            <WriteBox
              style={{ position: "absolute", ...place({ x: 1336.2, y: 124.7, width: 203.9, height: 56.7 }) }}
              data-sheet-words="otherVital"
            />

            <Label x={348.2} y={200.3} width={114} size={7.5} ink>
              {t("timeline.nutrition")}
            </Label>
            <Label x={463.1} y={191} width={620}>
              {t("timeline.food")}
            </Label>
            <WriteBox
              style={{ position: "absolute", ...place({ x: 463.1, y: 210.4, width: 622.3, height: 56.7 }) }}
              data-sheet-words="food"
            />
            <Label x={1105} y={200.1} width={240}>
              {t("timeline.amount")}
            </Label>
            <Label x={1351.3} y={191} width={200} hint={t("timeline.caloriesHint")}>
              {t("timeline.calories")}
            </Label>

            <Label x={1570.8} y={15.5} width={155}>
              {t("timeline.notes")}
            </Label>
            <Label x={1738} y={16.4} width={127} size={7} ink align="text-right">
              {t("timeline.void")}
            </Label>
            <Boxes side={side} block={block} top={{ x: MARGIN, y: top }} over={over} />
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
              <Label x={17.1} y={11.1} width={500} size={8} ink>
                {t("timeline.handoff.title")}
              </Label>
              <Label x={17.1} y={36.3} width={220} hint={t("timeline.dateHint")}>
                {t("timeline.date")}
              </Label>
              <Between x={111.8} y={63.7}>
                /
              </Between>
              <Label x={240.7} y={36.3} width={200}>
                {t("timeline.time")}
              </Label>
              <Between x={336.3} y={63.7}>
                :
              </Between>
              <Label x={17.1} y={142.8} width={75}>
                {t("timeline.handoff.from")}
              </Label>
              <Label x={17.1} y={199.4} width={75}>
                {t("timeline.handoff.to")}
              </Label>
              <Label x={576.4} y={36.3} width={397}>
                {t("timeline.handoff.next")}
              </Label>
              <WriteBox
                style={{ position: "absolute", ...place({ x: 576.4, y: 55.7, width: 396.7, height: 207.8 }) }}
                data-sheet-words="next"
              />
              <Boxes side={side} block="handoff" top={{ x: MARGIN, y: 1105 }} over={over} />
            </div>
          </div>
          <div
            className="border-base-content/55 absolute box-border border"
            style={place({ x: 995.5, y: 1009, width: 924.5, height: 272.1 })}
          >
            <Label x={15.1} y={9.1} width={800} size={8} ink>
              {t("newTodos.title")}
              <span className="text-base-content/75 font-normal" style={{ fontSize: typeInUnits(7) }}>
                {" "}
                · {t("newTodos.hint")}
              </span>
            </Label>
            <div className="absolute" style={place({ x: 15.1, y: 37.3, width: 890.4 })}>
              <NewTodoBoxes small />
            </div>
          </div>
        </>
      ) : null}

      <div className="absolute" style={place({ x: 0, y: 1312.8, width: WIDTH })}>
        <PeopleLegend label={t("timeline.writtenByLegend")} people={people} />
      </div>
      <Label x={0} y={1350.1} width={WIDTH} size={7} bold={false}>
        {t("timeline.painScale")}
      </Label>
    </section>
  );
}

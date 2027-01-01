import type { PrintedTimeline } from "@caretook/data/schema";
import type { SheetCode } from "./SheetFrame";
import type { SheetName } from "~/lib/booklet/sheetNames";
import type { SheetPerson } from "~/lib/booklet/sheetPeople";
import type { SheetRect, SheetSide } from "~/lib/booklet/sheetMap";

import { bookletLogs } from "@caretook/data/i18n";
import { RichText } from "~/lib/i18n/RichText";
import { useText } from "~/lib/i18n/useText";
import { Between, SheetBoxes, SheetCheckIn } from "./SheetCheckIn";
import { SheetFoot, SheetFrame, SheetHead } from "./SheetFrame";
import { inUnits, NewTodoBoxes, place, SHEET_MARGIN, SheetLabel, typeInUnits, WriteBox } from "./WriteIn";

// One side of the Timeline sheet, the standard one or a family's own, drawn to the unit from the sheet's map: every
// square and digit's box stands where the map has it, so that a photo of a filled one can be read.

/** A place on the page, from where the sheet's writing starts. */
const onSheet = (at: SheetRect): SheetRect => ({ ...at, x: at.x - SHEET_MARGIN, y: at.y - SHEET_MARGIN });

export function TimelineSide({
  sheet,
  title,
  headingId,
  names,
  pain,
  vitals,
  people,
  code,
  now,
}: {
  sheet: SheetSide;
  title: string;
  headingId: string;
  /** The names beside a check-in's symptom squares, as they print. */
  names: readonly SheetName[];
  /** Whether it has the strip of 0 to 10, said at its foot. */
  pain: boolean;
  /** Each with the unit it is printed in. */
  vitals: PrintedTimeline["vitals"];
  people: readonly SheetPerson[];
  /** What this print is scanned by; null on a page not printed by its button. */
  code: SheetCode | null;
  now: Date;
}) {
  const t = useText(bookletLogs);
  const { side, band } = sheet;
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

      {sheet.checkIns.map((checkIn, i) => (
        <SheetCheckIn
          key={checkIn.block}
          sheet={sheet}
          checkIn={checkIn}
          needed={i === 0}
          top={checkIn.rect.y - SHEET_MARGIN}
          names={names}
          vitals={vitals}
          people={people}
        />
      ))}

      {band ? (
        <>
          <div
            className="border-base-content/55 absolute box-border border"
            style={place(onSheet(band.handoff))}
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
                style={{
                  position: "absolute",
                  ...place({
                    ...band.next,
                    x: band.next.x - band.handoff.x,
                    y: band.next.y - band.handoff.y,
                  }),
                }}
                data-sheet-words="next"
              />
              <SheetBoxes sheet={sheet} block="handoff" from={band.handoff} people={people} />
            </div>
          </div>
          <div
            className="border-base-content/55 absolute box-border border"
            style={place(onSheet(band.newTodos))}
          >
            <SheetLabel x={15.1} y={9.1} width={800} size={8} ink>
              {t("newTodos.title")}
              <span className="text-base-content/75 font-normal" style={{ fontSize: typeInUnits(7) }}>
                {" "}
                · {t("newTodos.hint")}
              </span>
            </SheetLabel>
            <div className="absolute" style={place({ x: 15.1, y: 37.3, width: 890.4 })}>
              <NewTodoBoxes height={band.newTodoHeight} />
            </div>
          </div>
        </>
      ) : null}

      <SheetFoot label={t("timeline.writtenByLegend")} people={people}>
        {/* Without it its line stays, so the one above keeps its height. */}
        {pain ? t("timeline.painScale") : "\u00a0"}
      </SheetFoot>
    </SheetFrame>
  );
}

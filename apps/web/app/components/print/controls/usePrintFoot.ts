import type { PrintFoot } from "~/lib/native/print";

import { useEffect } from "react";

/** The narrowest sheet's room between its margins (landscape Letter), in CSS pixels. */
const ROOM = 960;
/** Kept between the two ends, the page numbers ("12 / 34") beside `end` included. */
const GAP = 80;
/** app.css's foot, 10pt. */
const FONT_PX = 40 / 3;

/** `text` cut to `room` pixels with an ellipsis, as `width` measures it. */
export const cutToRoom = (text: string, room: number, width: (text: string) => number) => {
  if (width(text) <= room) return text;
  const letters = [...new Intl.Segmenter().segment(text)].map((s) => s.segment);
  while (letters.length && width(`${letters.join("").trimEnd()}…`) > room) letters.pop();
  return `${letters.join("").trimEnd()}…`;
};

/** A CSS string holding `text` as it is. */
const cssString = (text: string) => `"${text.replace(/\s+/g, " ").replace(/["\\]/g, "\\$&")}"`;

/**
 * A line at the foot of every sheet this page prints, in the paper's margin:
 * `start` on the left, cut to fit on one line, `end` and the sheet's number
 * on the right. app.css's `@page` boxes print it from these properties; the
 * sheets with marks in their corners (`@page sheet`) have it as one line in
 * the middle, clear of the marks.
 * Safari repeats nothing on a sheet and leaves it out; the iPhone app draws
 * its own (`usePrint({ foot })`).
 */
export function usePrintFoot({ start, end }: PrintFoot) {
  useEffect(() => {
    const root = document.documentElement;
    const pen = document.createElement("canvas").getContext("2d");
    if (pen) pen.font = `${FONT_PX}px ${getComputedStyle(root).fontFamily}`;
    const width = (text: string) => pen?.measureText(text).width ?? 0;
    root.style.setProperty("--print-foot-start", cssString(cutToRoom(start, ROOM - GAP - width(end), width)));
    root.style.setProperty(
      "--print-foot-end",
      `${cssString(`${end} · `)} counter(page) " / " counter(pages)`,
    );
    const middle = ` · ${end} · `;
    root.style.setProperty(
      "--print-foot-middle",
      `${cssString(`${cutToRoom(start, ROOM - GAP - width(middle), width)}${middle}`)} counter(page) " / " counter(pages)`,
    );
    return () => {
      root.style.removeProperty("--print-foot-start");
      root.style.removeProperty("--print-foot-end");
      root.style.removeProperty("--print-foot-middle");
    };
  }, [start, end]);
}

// A made-up photo of the Timeline sheet for the tests: the page is drawn from the map with made-up marks, then
// seen as a phone might see it. No real sheet and nobody's writing is in it.

import type { SheetRect, SheetSide } from "../../../../lib/booklet/sheetMap";
import { applyFit, fitPoints, type Fit, type Grey, type Point, type SheetCode } from "./sheetReader";

/** What is in a box: filled in, a thin or a thick pen's tick, a stroke showing through from the back, or a digit's. */
export type Drawn = "filled" | "tick" | "thickTick" | "showThrough" | "digit";

export type SheetView = {
  /** The page's four corners in the photo, from its top left round: as shares of the photo's size. */
  corners?: readonly [Point, Point, Point, Point];
  /** The photo's size in pixels. */
  width?: number;
  height?: number;
  /** How much light is lost across the photo, from none (0) to all (1). */
  shade?: number;
  /** The writing out of focus, this far in units of the page. */
  blur?: number;
};

const PAPER = 245;
const corner = (x: number, y: number): Point => ({ x, y });
export const VIEWS = {
  upright: [corner(0.04, 0.04), corner(0.96, 0.04), corner(0.96, 0.96), corner(0.04, 0.96)],
  onItsHead: [corner(0.96, 0.96), corner(0.04, 0.96), corner(0.04, 0.04), corner(0.96, 0.04)],
  tilted: [corner(0.1, 0.07), corner(0.93, 0.03), corner(0.97, 0.95), corner(0.03, 0.9)],
  /** In a photo taller than wide. */
  quarter: [corner(0.95, 0.04), corner(0.95, 0.96), corner(0.05, 0.96), corner(0.05, 0.04)],
} as const;

function drawPage(side: SheetSide, marks: Readonly<Record<string, Drawn>>, blur: number): Grey {
  const { width, height } = side;
  const data = new Uint8Array(width * height).fill(PAPER);
  const fill = ({ x, y, width: w, height: h }: SheetRect, shade: number) => {
    for (let j = Math.round(y); j < Math.round(y + h); j++)
      data.fill(shade, j * width + Math.round(x), j * width + Math.round(x + w));
  };
  const stroke = (from: Point, to: Point, thick: number, shade: number) => {
    const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) * 2);
    for (let i = 0; i <= steps; i++) {
      const x = from.x + ((to.x - from.x) * i) / steps - thick / 2;
      const y = from.y + ((to.y - from.y) * i) / steps - thick / 2;
      fill({ x, y, width: thick, height: thick }, shade);
    }
  };
  for (const { x, y, width: w, height: h } of side.codes)
    fill({ x: x + (w * 4) / 29, y: y + (h * 4) / 29, width: (w * 21) / 29, height: (h * 21) / 29 }, 20);
  for (const { corner: which, rect, solid } of side.marks) {
    fill(rect, 10);
    if (solid) continue;
    const thick = 8;
    const left = which.endsWith("Left") ? rect.x + thick : rect.x;
    const top = which.startsWith("top") ? rect.y + thick : rect.y;
    fill({ x: left, y: top, width: rect.width - thick, height: rect.height - thick }, PAPER);
  }
  for (const { id, rect } of side.boxes) {
    const { x, y, width: w, height: h } = rect;
    fill(rect, 130);
    fill({ x: x + 2, y: y + 2, width: w - 4, height: h - 4 }, PAPER);
    const place = (across: number, down: number) => corner(x + w * across, y + h * down);
    const tick = (thick: number, shade: number) => {
      stroke(place(0.2, 0.5), place(0.42, 0.78), thick, shade);
      stroke(place(0.42, 0.78), place(0.95, 0.05), thick, shade);
    };
    const drawn = marks[id];
    if (drawn === "filled") fill({ x: x + 2, y: y + 2, width: w - 4, height: h - 4 }, 60);
    if (drawn === "tick") tick(1.5, 40);
    if (drawn === "thickTick") tick(3.5, 40);
    if (drawn === "showThrough") stroke(place(0.2, 0.3), place(0.8, 0.7), 4, 195);
    if (drawn === "digit") stroke(place(0.6, 0.2), place(0.45, 0.8), 4, 50);
  }
  const page = { width, height, data };
  return blur ? soften(soften(page, blur, 1), blur, width) : page;
}

/** Each pixel the mean of those within `far` along a row (`step` 1) or a column (`step` the width). */
function soften({ width, height, data }: Grey, far: number, step: number): Grey {
  const out = new Uint8Array(data.length);
  for (let at = 0; at < data.length; at++) {
    let sum = 0;
    for (let k = -far; k <= far; k++) sum += data[at + k * step] ?? PAPER;
    out[at] = sum / (2 * far + 1);
  }
  return { width, height, data: out };
}

/** The photo, its codes as a phone finds them, and the true place of every point of the page in it. */
export function drawSheet(
  side: SheetSide,
  marks: Readonly<Record<string, Drawn>> = {},
  { corners = VIEWS.upright, width = 2400, height = 1855, shade = 0, blur = 0 }: SheetView = {},
): { grey: Grey; codes: SheetCode[]; fit: Fit } {
  const page = drawPage(side, marks, blur);
  const ends = [corner(0, 0), corner(side.width, 0), corner(side.width, side.height), corner(0, side.height)];
  const seen = corners.map(({ x, y }) => corner(x * width, y * height));
  const fit = fitPoints(ends, seen)!;
  const back = fitPoints(seen, ends)!;
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const from = applyFit(back, { x, y });
      const [px, py] = [Math.round(from.x), Math.round(from.y)];
      const on = px >= 0 && py >= 0 && px < side.width && py < side.height;
      data[y * width + x] = (on ? page.data[py * side.width + px]! : 90) * (1 - (shade * x) / width);
    }
  const codes = side.codes.map(({ x, y, width: w, height: h }) => ({
    text: side.texts[0]!,
    corners: [
      corner(x + (w * 4) / 29, y + (h * 4) / 29),
      corner(x + (w * 25) / 29, y + (h * 4) / 29),
      corner(x + (w * 25) / 29, y + (h * 25) / 29),
      corner(x + (w * 4) / 29, y + (h * 25) / 29),
    ].map((point) => applyFit(fit, point)),
  }));
  return { grey: { width, height, data }, codes, fit };
}

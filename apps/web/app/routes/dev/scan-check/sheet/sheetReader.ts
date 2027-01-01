// Reads a photo of a filled Timeline sheet: a grey picture and the corners of its two codes in, a reading out. The
// same code runs in the label check on the phone and on the Mac over the kept photos (scripts/scan-check/
// readSheets.mjs), so a change is tried on photos already taken.
//
// It lays the page flat by its codes, sharpens that by the four corner marks, settles which way is up by the solid
// one, and measures the ink in each box against the paper's own white beside it, so a shadow is no ink. Squares are
// judged here; a written digit is cut out for a text reader (`digitPictures`) and its answers are weighed here
// (`judgeDigits`). Whatever isn't clearly one thing or the other is unsure, for the person to say.
//
// Types alone are imported, so Node can run it.

import type { SheetBox, SheetCorner, SheetRect, SheetSide } from "../../../../lib/booklet/sheetMap";

/** Changed with any change to what a photo is read as. */
export const SHEET_READER_VERSION = 1;

/** Every number the reading turns on. Millimetres are the printed page's. */
export const LIMITS = {
  /** A point is ink when it is darker than this share of the white near it; `pale` counts faint strokes too. */
  ink: 0.72,
  pale: 0.85,
  /** A square with this share of ink is filled: filled in it has 0.98 and up, a thick tick little over 0.11. */
  filled: 0.6,
  /** A box is empty only under both: a soft tick has next to no ink at the dark cut and 0.15 at the pale one. */
  emptyInk: 0.01,
  emptyPale: 0.02,
  /** How far inside a box's outline it is measured, and a digit is cut out. */
  squareInsetMm: 0.7,
  digitInsetMm: 0.6,
  cutInsetMm: 0.45,
  /** Points a side measured in a box. */
  points: 20,
  /** The white near a box: this percentile of the brightness this far round its middle. */
  whiteMm: 5,
  whitePercentile: 0.9,
  whitePoints: 14,
  /** How badly the codes alone may fit, as a share of the picture's long side. */
  fitMost: 4 / 2400,
  /** A corner mark is looked for this far round its place, weighs this many code corners, and three are needed. */
  markMm: 2.5,
  markWeight: 3,
  marksLeast: 3,
  /** The solid mark must be darker than every other mark by this much, or the way up isn't known. */
  wayUpLeast: 0.1,
  /** A digit picture: pixels a unit of the page, white round it in pixels, and between two boxes in units. */
  cutZoom: 4,
  cutMargin: 40,
  cutGap: 6,
  /** One box alone is drawn this many times in a row: a text reader often finds no text in a single digit. */
  aloneTimes: 3,
} as const;

/** Brightness by pixel, 0 black to 255 white, row by row from the top. */
export type Grey = { width: number; height: number; data: Uint8Array };
export type Point = { x: number; y: number };
/** A code as found: its text and its symbol's four corners in the grey picture, in order round it. */
export type SheetCode = { text: string; corners: readonly Point[] };
/** Page to picture: x' = (0x + 1y + 2) / w, y' = (3x + 4y + 5) / w, w = 6x + 7y + 8. */
export type Fit = readonly number[];

/** No code; one of the two only; not a sheet this build knows; or it can't be laid flat, whole and way up. */
export type PlaceFailure = "noCode" | "oneCode" | "otherSheet" | "noFit";
export type Placed = { fit: Fit; marks: SheetCorner[]; wayUp: number };

export const applyFit = (m: Fit, { x, y }: Point): Point => {
  const w = m[6]! * x + m[7]! * y + m[8]!;
  return { x: (m[0]! * x + m[1]! * y + m[2]!) / w, y: (m[3]! * x + m[4]! * y + m[5]!) / w };
};

/** The least-squares fit from page points to picture points; null when they don't settle one. */
export function fitPoints(from: readonly Point[], to: readonly Point[]): Fit | null {
  // Coordinates in thousands, so that no term dwarfs another.
  const s = 1000;
  const rows = Array.from({ length: 8 }, () => new Array<number>(9).fill(0));
  for (const [i, a] of from.entries()) {
    const b = to[i]!;
    const [x, y, u, v] = [a.x / s, a.y / s, b.x / s, b.y / s];
    for (const r of [
      [x, y, 1, 0, 0, 0, -x * u, -y * u, u],
      [0, 0, 0, x, y, 1, -x * v, -y * v, v],
    ])
      for (let j = 0; j < 8; j++) for (let k = 0; k < 9; k++) rows[j]![k]! += r[j]! * r[k]!;
  }
  for (let c = 0; c < 8; c++) {
    let best = c;
    for (let r = c; r < 8; r++) if (Math.abs(rows[r]![c]!) > Math.abs(rows[best]![c]!)) best = r;
    [rows[c], rows[best]] = [rows[best]!, rows[c]!];
    if (Math.abs(rows[c]![c]!) < 1e-12) return null;
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const by = rows[r]![c]! / rows[c]![c]!;
      for (let k = c; k < 9; k++) rows[r]![k]! -= by * rows[c]![k]!;
    }
  }
  const h = rows.map((row, i) => row[8]! / row[i]!);
  return [h[0]!, h[1]!, h[2]! * s, h[3]!, h[4]!, h[5]! * s, h[6]! / s, h[7]! / s, 1];
}

/** The brightness at a place between pixels, 0 to 1; -1 outside the picture. */
function brightness({ width, height, data }: Grey, { x, y }: Point): number {
  if (!(x >= 0 && y >= 0 && x <= width - 1 && y <= height - 1)) return -1;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(x0 + 1, width - 1);
  const y1 = Math.min(y0 + 1, height - 1);
  const fx = x - x0;
  const fy = y - y0;
  const top = data[y0 * width + x0]! * (1 - fx) + data[y0 * width + x1]! * fx;
  const foot = data[y1 * width + x0]! * (1 - fx) + data[y1 * width + x1]! * fx;
  return (top * (1 - fy) + foot * fy) / 255;
}

/** The brightness of `n` by `n` points spread evenly over a part of the page, those outside the picture left out. */
function sample(grey: Grey, fit: Fit, { x, y, width, height }: SheetRect, n: number): number[] {
  const found: number[] = [];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const v = brightness(
        grey,
        applyFit(fit, { x: x + (width * (i + 0.5)) / n, y: y + (height * (j + 0.5)) / n }),
      );
      if (v >= 0) found.push(v);
    }
  return found;
}

const inset = ({ x, y, width, height }: SheetRect, by: number): SheetRect => ({
  x: x + by,
  y: y + by,
  width: width - 2 * by,
  height: height - 2 * by,
});

/** The paper's own white near a box. */
function whiteNear(grey: Grey, fit: Fit, { x, y, width, height }: SheetRect, side: SheetSide): number {
  const far = LIMITS.whiteMm * side.unitsPerMm;
  const round = { x: x + width / 2 - far, y: y + height / 2 - far, width: 2 * far, height: 2 * far };
  const found = sample(grey, fit, round, LIMITS.whitePoints).sort((a, b) => a - b);
  return Math.max(found[Math.floor(found.length * LIMITS.whitePercentile)] ?? 1, 0.05);
}

const mean = (all: readonly number[]) => all.reduce((sum, v) => sum + v, 0) / Math.max(all.length, 1);
/** How dark a part of the page is on the whole: 0 white, 1 black. */
const darkness = (points: readonly number[], white: number) =>
  mean(points.map((v) => Math.max(0, 1 - v / white)));

/** A code's symbol without its quiet zone: its corners, clockwise from the top left. */
function symbolCorners({ x, y, width, height }: SheetRect): Point[] {
  const quiet = (width * 4) / 29;
  const [left, top, right, foot] = [x + quiet, y + quiet, x + width - quiet, y + height - quiet];
  return [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: foot },
    { x: left, y: foot },
  ];
}

const isLeft = (corner: SheetCorner) => corner === "topLeft" || corner === "bottomLeft";
const isTop = (corner: SheetCorner) => corner === "topLeft" || corner === "topRight";

/** The page place of a corner mark's outer corner as the picture shows it, near where the fit puts it. */
function outerCorner(
  grey: Grey,
  fit: Fit,
  { corner, rect }: SheetSide["marks"][number],
  side: SheetSide,
): Point | null {
  const round = LIMITS.markMm * side.unitsPerMm;
  const n = 120;
  const span = rect.width + 2 * round;
  const from = { x: rect.x - round, y: rect.y - round };
  const points = sample(grey, fit, { ...from, width: span, height: span }, n);
  if (points.length < n * n) return null;
  let low = 1;
  let high = 0;
  for (const v of points) {
    low = Math.min(low, v);
    high = Math.max(high, v);
  }
  if (high - low < 0.15) return null;
  const cut = (low + high) / 2;
  const across = new Array<number>(n).fill(0);
  const down = new Array<number>(n).fill(0);
  for (const [at, v] of points.entries())
    if (v < cut) {
      across[at % n]! += 1;
      down[Math.floor(at / n)]! += 1;
    }
  const edge = (counts: number[], first: boolean) => {
    const enough = Math.max(...counts) / 2;
    const all = counts.flatMap((c, i) => (c >= enough ? [i] : []));
    return first ? all[0]! : all.at(-1)! + 1;
  };
  return {
    x: from.x + (span * edge(across, isLeft(corner))) / n,
    y: from.y + (span * edge(down, isTop(corner))) / n,
  };
}

/**
 * Lays the page flat: where every place of `side` is in the picture. Which code is which and where each one's
 * corners begin isn't trusted, so every way round is tried.
 */
export function placeSheet(
  grey: Grey,
  codes: readonly SheetCode[],
  side: SheetSide | null,
): Placed | { failed: PlaceFailure } {
  if (!codes.length) return { failed: "noCode" };
  // Another code in view (a parcel's, a poster's) is nobody's business here.
  const own = side ? codes.filter(({ text }) => side.texts.includes(text)) : [];
  if (!side || !own.length) return { failed: "otherSheet" };
  if (own.length === 1) return { failed: "oneCode" };
  if (own.length > 2 || own[0]!.text !== own[1]!.text) return { failed: "noFit" };

  const printed = side.codes.flatMap(symbolCorners);
  const ways = [0, 1]
    .flatMap((swap) =>
      [0, 1, 2, 3].map((turn) => {
        const seen = [own[swap]!, own[1 - swap]!].flatMap(({ corners }) =>
          corners.map((_, i) => corners[(i + turn) % 4]!),
        );
        const fit = fitPoints(printed, seen);
        const off = fit
          ? Math.sqrt(
              mean(
                printed.map((p, i) => {
                  const q = applyFit(fit, p);
                  return (q.x - seen[i]!.x) ** 2 + (q.y - seen[i]!.y) ** 2;
                }),
              ),
            )
          : Infinity;
        return { fit, seen, off };
      }),
    )
    .sort((a, b) => a.off - b.off);

  let best: Placed | null = null;
  const most = LIMITS.fitMost * Math.max(grey.width, grey.height);
  for (const { fit: rough, seen, off } of ways.slice(0, 2)) {
    if (!rough || off > most) continue;
    let fit: Fit = rough;
    let marks: SheetCorner[] = [];
    // Twice: the first try's better fit finds the marks better.
    for (let round = 0; round < 2; round++) {
      const from = [...printed];
      const to = [...seen];
      marks = [];
      for (const mark of side.marks) {
        const found = outerCorner(grey, fit, mark, side);
        if (!found) continue;
        marks.push(mark.corner);
        const { x, y, width, height } = mark.rect;
        const outer = { x: isLeft(mark.corner) ? x : x + width, y: isTop(mark.corner) ? y : y + height };
        for (let i = 0; i < LIMITS.markWeight; i++) {
          from.push(outer);
          to.push(applyFit(fit, found));
        }
      }
      if (marks.length >= LIMITS.marksLeast) fit = fitPoints(from, to) ?? fit;
    }
    const dark = side.marks.map((mark) => ({
      solid: mark.solid,
      dark: darkness(sample(grey, fit, mark.rect, LIMITS.whitePoints), whiteNear(grey, fit, mark.rect, side)),
    }));
    const wayUp =
      Math.max(...dark.filter(({ solid }) => solid).map((one) => one.dark)) -
      Math.max(...dark.filter(({ solid }) => !solid).map((one) => one.dark));
    if (!best || wayUp > best.wayUp) best = { fit, marks, wayUp };
  }
  if (!best || best.wayUp < LIMITS.wayUpLeast) return { failed: "noFit" };
  // A box beyond the picture's edge would read as empty: the page must be in it whole, as far as its boxes go.
  const { fit } = best;
  const inside = ({ rect: { x, y, width, height } }: SheetBox) =>
    [
      { x, y },
      { x: x + width, y },
      { x, y: y + height },
      { x: x + width, y: y + height },
    ].every((corner) => brightness(grey, applyFit(fit, corner)) >= 0);
  return side.boxes.every(inside) ? best : { failed: "noFit" };
}

/** `ink` and `pale`: the shares of points darker than each cut; `dark`: how dark it is on the whole. */
export type Measured = { ink: number; pale: number; dark: number; white: number };

const thousandth = (value: number) => Math.round(value * 1000) / 1000;

/** The ink in each box, in the order of the side's boxes. */
export function measure(grey: Grey, fit: Fit, side: SheetSide): Measured[] {
  return side.boxes.map(({ kind, rect }) => {
    const by = (kind === "square" ? LIMITS.squareInsetMm : LIMITS.digitInsetMm) * side.unitsPerMm;
    const points = sample(grey, fit, inset(rect, by), LIMITS.points);
    const white = whiteNear(grey, fit, rect, side);
    const under = (cut: number) => points.filter((v) => v < cut * white).length / points.length;
    return {
      ink: thousandth(under(LIMITS.ink)),
      pale: thousandth(under(LIMITS.pale)),
      dark: thousandth(darkness(points, white)),
      white: thousandth(white),
    };
  });
}

const isEmpty = ({ ink, pale }: Measured) => ink < LIMITS.emptyInk && pale < LIMITS.emptyPale;

/** A square's reading. Any ink that doesn't fill it (a tick, a stray stroke) is asked about, `filled` proposed. */
export const judgeSquare = (box: Measured): { read: "filled" | "empty"; sure: boolean } =>
  isEmpty(box) ? { read: "empty", sure: true } : { read: "filled", sure: box.ink >= LIMITS.filled };

/** Whether anything is written in a digit's box. */
export const hasDigit = (box: Measured) => !isEmpty(box);

/** Written boxes for a text reader, way up, on white: one alone (`aloneTimes` over), or a field's side by side. */
export type DigitPicture = Grey & {
  field: string;
  kind: "alone" | "strip";
  /** The written boxes in it, by id, from the left. */
  boxes: string[];
};

/** A digit's field, whichever block it is in: its boxes' id without its last part. */
export const fieldOf = (id: string) => id.slice(0, id.lastIndexOf("."));

/** Two pictures of every written digit: its box alone, and its whole field, so that one reading checks the other. */
export function digitPictures(
  grey: Grey,
  fit: Fit,
  side: SheetSide,
  written: ReadonlySet<string>,
): DigitPicture[] {
  const { cutZoom: zoom, cutMargin: margin } = LIMITS;
  /** The insides alone, so that no outline and no printed separator is in it, each as light as its own paper. */
  const draw = (boxes: readonly SheetBox[]): Grey => {
    const cuts = boxes.map(({ rect }) => ({
      cut: inset(rect, LIMITS.cutInsetMm * side.unitsPerMm),
      white: whiteNear(grey, fit, rect, side),
    }));
    const wide = Math.floor(cuts[0]!.cut.width * zoom);
    const high = Math.floor(cuts[0]!.cut.height * zoom);
    const step = wide + LIMITS.cutGap * zoom;
    const width = 2 * margin + step * (boxes.length - 1) + wide;
    const height = 2 * margin + high;
    const data = new Uint8Array(width * height).fill(255);
    for (const [n, { cut, white }] of cuts.entries())
      for (let j = 0; j < high; j++)
        for (let i = 0; i < wide; i++) {
          const v = brightness(grey, applyFit(fit, { x: cut.x + i / zoom, y: cut.y + j / zoom }));
          const at = (j + margin) * width + margin + n * step + i;
          data[at] = v < 0 ? 255 : Math.min(255, Math.round((v / white) * 255));
        }
    return { width, height, data };
  };
  const digits = side.boxes.filter(({ kind }) => kind === "digit");
  return [...new Set(digits.map(({ id }) => fieldOf(id)))].flatMap((field) => {
    const boxes = digits.filter(({ id }) => fieldOf(id) === field);
    const inked = boxes.filter(({ id }) => written.has(id));
    if (!inked.length) return [];
    return [
      ...inked.map((box) => ({
        ...draw(new Array<SheetBox>(LIMITS.aloneTimes).fill(box)),
        field,
        kind: "alone" as const,
        boxes: [box.id],
      })),
      { ...draw(boxes), field, kind: "strip" as const, boxes: inked.map(({ id }) => id) },
    ];
  });
}

/** What a text reader found in one picture, from the left. `turned`: it took those words to stand on their head. */
export type DigitWords = readonly { text: string; turned?: boolean }[];

const ON_ITS_HEAD: Record<string, string> = { "0": "0", "1": "1", "6": "9", "8": "8", "9": "6" };
/** A text reader doesn't know that only digits stand here. */
const LOOKS_LIKE: Record<string, string> = { O: "0", o: "0", "•": "0", l: "1", I: "1", "|": "1" };

/** The digits in a reader's words, or "" when anything else is among them. */
export function digitsIn(words: DigitWords): string {
  const said = words.map(({ text, turned }) => {
    const all = [...text.replace(/\s/g, "")].map((c) => LOOKS_LIKE[c] ?? c);
    return turned ? all.reverse().map((c) => ON_ITS_HEAD[c] ?? "?") : all;
  });
  const digits = said.flat().join("");
  return /^\d+$/.test(digits) ? digits : "";
}

/** The digit one box gave by itself, drawn several times over: "" unless all that was read of it is one digit. */
export function digitAlone(words: DigitWords): string {
  const digits = digitsIn(words);
  return new Set(digits).size === 1 ? digits[0]! : "";
}

/**
 * A field's written digits, weighed: `alone` what each box gave by itself ("" for no answer), `strip` what the
 * field gave as one. The reader says where words are, not letters, so a strip answers only when it has as many
 * digits as there are written boxes. Sure when both agree, but never of a 6 or 9 with no other digit beside it:
 * nothing there says which way is up.
 */
export function judgeDigits(
  alone: readonly string[],
  strip: string,
): { read: string | null; sure: boolean }[] {
  const line = strip.length === alone.length ? strip : "";
  return alone.map((single, i) => {
    const read = line[i] || single || null;
    const lone = alone.length === 1 && (read === "6" || read === "9");
    return { read, sure: read !== null && line[i] === single && !lone };
  });
}

/** A square's `read` is `filled` or `empty`; a digit's is itself, `empty`, or null for ink no digit was read in. */
export type BoxReading = Measured & {
  id: string;
  read: string | null;
  sure: boolean;
  /** What the text reader said of a written digit, word for word: its box alone, and its whole field. */
  alone?: DigitWords;
  strip?: DigitWords;
};
export type SheetReading = Placed & { boxes: BoxReading[] };

/** The whole reading. `readDigits` is the text reader of whatever it runs on: an answer for each picture, in order. */
export async function readSheet(
  grey: Grey,
  codes: readonly SheetCode[],
  side: SheetSide | null,
  readDigits: (pictures: DigitPicture[]) => Promise<readonly DigitWords[]>,
): Promise<SheetReading | { failed: PlaceFailure }> {
  const placed = placeSheet(grey, codes, side);
  if ("failed" in placed || !side) return "failed" in placed ? placed : { failed: "otherSheet" };
  const measured = measure(grey, placed.fit, side);
  const written = new Set(
    side.boxes.filter(({ kind }, i) => kind === "digit" && hasDigit(measured[i]!)).map(({ id }) => id),
  );
  const pictures = digitPictures(grey, placed.fit, side, written);
  const words = pictures.length ? await readDigits(pictures) : [];
  const digits = new Map<string, Pick<BoxReading, "read" | "sure" | "alone" | "strip">>();
  for (const [at, { kind, boxes }] of pictures.entries()) {
    if (kind !== "strip") continue;
    const alone = boxes.map(
      (id) => words[pictures.findIndex((one) => one.kind === "alone" && one.boxes[0] === id)] ?? [],
    );
    const strip = words[at] ?? [];
    const judged = judgeDigits(alone.map(digitAlone), digitsIn(strip));
    for (const [i, id] of boxes.entries()) digits.set(id, { ...judged[i]!, alone: alone[i]!, strip });
  }
  const boxes = side.boxes.map(({ id, kind }, i): BoxReading => {
    const box = measured[i]!;
    if (kind === "square") return { id, ...box, ...judgeSquare(box) };
    return { id, ...box, ...(digits.get(id) ?? { read: "empty", sure: true }) };
  });
  return { ...placed, boxes };
}

/** A part of the page laid flat, `scale` pixels a unit; beyond the picture's edge it is white. */
export function flatten(grey: Grey, fit: Fit, rect: SheetRect, scale: number): Grey {
  const width = Math.round(rect.width * scale);
  const height = Math.round(rect.height * scale);
  const data = new Uint8Array(width * height);
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const v = brightness(grey, applyFit(fit, { x: rect.x + i / scale, y: rect.y + j / scale }));
      data[j * width + i] = v < 0 ? 255 : Math.round(v * 255);
    }
  return { width, height, data };
}

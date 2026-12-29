/**
 * How a medicine's example drawing makes half a turn about its upright axis, from the side with its facts to its
 * front (`ScanExamples`). Each part that moves is a flat picture of its own, moved by transform and opacity
 * alone, so the phone's compositor turns it while the camera and the reader run. Where the turn starts and where
 * it ends no part is moved: each side is drawn as it stands to the front.
 *
 * Units are the drawings' own; an angle is in radians, 0 to the front, -PI at the back, PI round there again.
 */
export type SpinPart = "label" | "plug" | "front" | "side" | "near" | "far" | "top";
/** Which side a part is on: `first` faces the person as the turn starts, `last` as it ends. */
export type SpinSide = "first" | "last";

/** Where a part is: x' = a x + c y + e, y' = b x + d y + f, and whether it faces the person. */
type Place = { a: number; b: number; c: number; d: number; e: number; f: number; seen: number };

/** A bottle: its radius, and half its label's width (both bottles', near enough). */
const ROUND = { radius: 92, label: 78 };
/** The box: half its width and its depth, and how far its back is drawn right and up of its front. */
const BOX = { half: 94, depth: 90, right: 22, up: -30 };

/** The label round a bottle: its two edges go round the front, and what is past the side is not seen. */
function label(angle: number): Place {
  const half = Math.asin(ROUND.label / ROUND.radius);
  const edge = (at: number) => ROUND.radius * Math.sin(Math.max(-Math.PI / 2, Math.min(Math.PI / 2, at)));
  const left = edge(angle - half);
  const right = edge(angle + half);
  const a = (right - left) / (2 * ROUND.label);
  return { a, b: 0, c: 0, d: 1, e: (left + right) / 2, f: 0, seen: a > 0.001 ? 1 : 0 };
}

/** The box's point at x and z (0,0 its axis, z away from the person), seen a little from the right and above. */
function boxPoint(x: number, z: number, angle: number) {
  const away = x * Math.sin(angle) + z * Math.cos(angle) + BOX.depth / 2;
  return {
    x: x * Math.cos(angle) - z * Math.sin(angle) + (BOX.right / BOX.depth) * away,
    y: (BOX.up / BOX.depth) * away,
  };
}

/** Where a face goes that at rest is drawn along `from`..`to`: the upright ones stay upright. */
function face(
  drawn: readonly [readonly [number, number], readonly [number, number]],
  is: typeof drawn,
  angle: number,
) {
  const [d0, d1] = drawn.map(([x, z]) => boxPoint(x, z, 0)) as [Point, Point];
  const [p0, p1] = is.map(([x, z]) => boxPoint(x, z, angle)) as [Point, Point];
  const wide = d1.x - d0.x;
  const a = (p1.x - p0.x) / wide;
  const b = (p1.y - p0.y - (d1.y - d0.y)) / wide;
  return { a, b, c: 0, d: 1, e: p0.x - a * d0.x, f: p0.y - d0.y - b * d0.x };
}
type Point = { x: number; y: number };

/** The box's top, whose own height on the picture is `lid`. */
function top(angle: number, lid: number): Place {
  const origin = boxPoint(0, 0, angle);
  const along = boxPoint(1, 0, angle);
  const back = boxPoint(0, 1, angle);
  const rest = boxPoint(0, 0, 0);
  const [xx, xy] = [along.x - origin.x, along.y - origin.y];
  const [zx, zy] = [back.x - origin.x, back.y - origin.y];
  // At rest x is drawn (1, 0) and z (right, up) / depth.
  const [rx, ry] = [BOX.right / BOX.depth, BOX.up / BOX.depth];
  const c = (zx - rx * xx) / ry;
  const d = (zy - rx * xy) / ry;
  const y = rest.y + lid;
  return {
    a: xx,
    b: xy,
    c,
    d,
    e: origin.x - xx * rest.x - c * y,
    f: origin.y + lid - xy * rest.x - d * y,
    seen: 1,
  };
}

/** Where the box's top edge is drawn. */
const LID = -112;

export function placeOf(part: SpinPart, angle: number): Place {
  const { half, depth } = BOX;
  const near = -depth / 2;
  const far = depth / 2;
  const still = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
  const front = [
    [-half, near],
    [half, near],
  ] as const;
  switch (part) {
    case "label":
      return label(angle);
    case "plug":
      // The bottle's own colour where a label stands: gone while either label rests there.
      return { ...still, seen: Math.min(1, Math.min(-angle, Math.PI + angle) / (Math.PI / 4)) };
    case "front": {
      const at = face(front, front, angle);
      return { ...at, seen: at.a > 0.001 ? 1 : 0 };
    }
    case "side": {
      const side = [
        [half, near],
        [half, far],
      ] as const;
      const at = face(side, side, angle);
      return { ...at, seen: at.a > 0.001 ? 1 : 0 };
    }
    // The side's two upright edges only slide: on the side itself, drawn narrow at rest, they would grow fat.
    case "near":
    case "far": {
      const z = part === "near" ? near : far;
      const drawn = boxPoint(half, z, 0);
      const is = boxPoint(half, z, angle);
      return { ...still, e: is.x - drawn.x, f: is.y - drawn.y, seen: placeOf("side", angle).seen };
    }
    case "top":
      return top(angle, LID);
  }
}

/** How long the half turn takes, in seconds. */
export const SPIN_TIME = 1;
const STEPS = 60;

/** How far right and up a point is drawn for each unit it is away: the box is seen from the right and above. */
const AWAY = { x: BOX.right / BOX.depth, y: BOX.up / BOX.depth };
const matrix3d = (...columns: readonly number[][]) =>
  `matrix3d(${[...columns.flatMap((column) => [...column, 0]), 0, 0, 0, 1].join(", ")})`;
const SEEN_FROM = matrix3d([1, 0, 0], [0, 1, 0], [AWAY.x, AWAY.y, 1]);
/** What is drawn as it stands at rest, laid back where it is on the box: its side, and its top. */
const LAID = {
  side: matrix3d([0, -AWAY.y / AWAY.x, 1 / AWAY.x], [0, 1, 0], [1, 0, 0]),
  top: matrix3d([1, 0, 0], [-AWAY.x / AWAY.y, 0, 1 / AWAY.y], [0, 1, 0]),
};

/**
 * A part's own turning, about 0,0. The box's faces turn by a real `rotateY`: between two frames a browser blends
 * an angle exactly, but takes a plain matrix apart and puts it together wrong where a face stands edge-on (the
 * lid came loose for a frame).
 */
function turning(part: SpinPart, angle: number, a: number): string {
  const turn = `${SEEN_FROM} rotateY(${Number((-angle).toFixed(5))}rad)`;
  switch (part) {
    case "label":
      return `scaleX(${Number(a.toFixed(4))})`;
    case "front":
      return turn;
    case "side":
    case "top":
      return `${turn} ${LAID[part]}`;
    case "plug":
    case "near":
    case "far":
      return "";
  }
}

/** How far the half turn has come at a step's time, starting and stopping softly, as an angle. */
function angleAt(time: number, side: SpinSide) {
  const turned = time < 0.5 ? 2 * time ** 2 : 1 - 2 * (1 - time) ** 2;
  return Math.PI * (side === "first" ? turned : turned - 1);
}

/**
 * One part's keyframes over the half turn, starting and stopping softly. The two sides' parts never show in one
 * place: each is seen only while it faces the person, so their words don't mix though all is see-through.
 */
export function spinFrames(
  part: SpinPart,
  side: SpinSide,
  view: { width: number; height: number },
): Keyframe[] {
  const round = (n: number) => Number(n.toFixed(4)) + 0;
  return Array.from({ length: STEPS + 1 }, (_, step): Keyframe => {
    const time = step / STEPS;
    const angle = angleAt(time, side);
    const at = placeOf(part, angle);
    return {
      offset: time,
      opacity: round(at.seen),
      transform:
        `translate(${round((at.e / view.width) * 100)}%, ${round((at.f / view.height) * 100)}%) ${turning(part, angle, at.a)}`.trim(),
    };
  });
}

/**
 * What the box's side and top need besides, where it is shown large: how much thinner or wider its slanted edges are
 * drawn, so that each looks as wide as it does at rest, with ends that don't stick out. Not for a drawing over a
 * running camera: unlike `spinFrames` it is redrawn at each frame.
 */
export function edgeFrames(part: "side" | "top", side: SpinSide): Keyframe[] {
  const away = Math.hypot(BOX.right, BOX.up);
  return Array.from({ length: STEPS + 1 }, (_, step): Keyframe => {
    const { a, b, c, d } = placeOf(part, angleAt(step / STEPS, side));
    const area = Math.abs(a * d - b * c);
    // A line along x, y of the drawing is made this much wider by the face's slant.
    const undo = (x: number, y: number) =>
      Math.min(2, Math.hypot(a * x + c * y, b * x + d * y) / Math.max(area, 0.01));
    return {
      offset: step / STEPS,
      "--edge-along": undo(1, 0).toFixed(3),
      "--edge-away": undo(BOX.right / away, BOX.up / away).toFixed(3),
      "--edge-cap": "butt",
    };
  });
}

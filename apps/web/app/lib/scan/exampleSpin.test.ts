import { describe, expect, test } from "vitest";

import type { SpinPart, SpinSide } from "./exampleSpin";
import { edgeFrames, placeOf, spinFrames } from "./exampleSpin";

const PARTS: SpinPart[] = ["label", "front", "side", "near", "far", "top"];
const VIEW = { width: 390, height: 372 };

/** Where a browser puts the point x, y by a frame's transform, its functions applied last to first. */
function put(transform: string, x: number, y: number) {
  let [px, py, pz] = [x, y, 0];
  for (const [, name, inside] of [...transform.matchAll(/(\w+)\(([^)]*)\)/g)].reverse()) {
    const n = inside!.split(",").map(Number.parseFloat) as [number, number, ...number[]];
    if (name === "translate") [px, py] = [px + (n[0] / 100) * VIEW.width, py + (n[1] / 100) * VIEW.height];
    else if (name === "scaleX") px *= n[0];
    else if (name === "rotateY")
      [px, pz] = [px * Math.cos(n[0]) + pz * Math.sin(n[0]), pz * Math.cos(n[0]) - px * Math.sin(n[0])];
    else
      [px, py, pz] = [0, 1, 2].map(
        (row) => n[row]! * px + n[4 + row]! * py + n[8 + row]! * pz + n[12 + row]!,
      ) as [number, number, number];
  }
  return [px, py] as const;
}
/** A few points of the drawings, and that a frame leaves them where they are drawn. */
const POINTS = [
  [-94, -112],
  [116, -142],
  [94, 138],
] as const;
const rests = (frame: Keyframe, part: string) => {
  expect(frame.opacity, part).toBe(1);
  for (const [x, y] of POINTS) {
    const [px, py] = put(String(frame.transform), x, y);
    expect(px, part).toBeCloseTo(x, 1);
    expect(py, part).toBeCloseTo(y, 1);
  }
};

describe("a medicine's example drawing turning", () => {
  test("the first side starts at rest and the last side ends there, so nothing jumps", () => {
    for (const part of PARTS) {
      rests(spinFrames(part, "first", VIEW)[0]!, part);
      rests(spinFrames(part, "last", VIEW).at(-1)!, part);
    }
    // What stands in for the label is seen at neither end.
    const plug = spinFrames("plug", "last", VIEW);
    expect([plug[0]!.opacity, plug[30]!.opacity, plug.at(-1)!.opacity]).toEqual([0, 1, 0]);
  });

  test("the far side is not seen at either end", () => {
    for (const part of ["label", "front"] as const) {
      expect(spinFrames(part, "last", VIEW)[0]!.opacity).toBe(0);
      expect(spinFrames(part, "first", VIEW).at(-1)!.opacity).toBe(0);
    }
  });

  test("the two sides' words never lie over one another", () => {
    // Where a part drawn from -half to half stands across the picture, at an angle.
    const across = (part: SpinPart, half: number, angle: number) => {
      const { a, e, seen } = placeOf(part, angle);
      return seen ? ([e - a * half, e + a * half] as const) : null;
    };
    for (const [part, half] of [
      ["label", 78],
      ["front", 78],
    ] as const)
      for (let turned = 0; turned <= Math.PI; turned += Math.PI / 90) {
        const first = across(part, half, turned);
        const last = across(part, half, turned - Math.PI);
        if (first && last) expect(last[1], part).toBeLessThanOrEqual(first[0] + 1e-6);
      }
  });

  test("the box's faces meet at their shared edge all the way round", () => {
    for (let angle = -1.2; angle <= 0; angle += 0.2) {
      const front = placeOf("front", angle);
      const side = placeOf("side", angle);
      // The front's right edge and the side's near one are both drawn at x 94.
      expect(front.a * 94 + front.e).toBeCloseTo(side.a * 94 + side.e, 6);
      expect(front.b * 94 + front.f).toBeCloseTo(side.b * 94 + side.f, 6);
      const top = placeOf("top", angle);
      expect(top.a * 94 + top.c * -112 + top.e).toBeCloseTo(front.a * 94 + front.e, 6);
      expect(top.b * 94 + top.d * -112 + top.f).toBeCloseTo(front.b * 94 - 112 + front.f, 6);
    }
  });

  test("each frame puts a part where the turn has it", () => {
    for (const part of PARTS)
      spinFrames(part, "last", VIEW).forEach((frame, step, { length }) => {
        const time = step / (length - 1);
        const turned = time < 0.5 ? 2 * time ** 2 : 1 - 2 * (1 - time) ** 2;
        const at = placeOf(part, Math.PI * (turned - 1));
        for (const [x, y] of POINTS) {
          const [px, py] = put(String(frame.transform), x, y);
          expect(px, `${part} ${step}`).toBeCloseTo(at.a * x + at.c * y + at.e, 1);
          expect(py, `${part} ${step}`).toBeCloseTo(at.b * x + at.d * y + at.f, 1);
        }
      });
  });

  test("every part's frames run the whole turn", () => {
    for (const side of ["first", "last"] satisfies SpinSide[])
      for (const part of PARTS) {
        const offsets = spinFrames(part, side, VIEW).map(({ offset }) => offset);
        expect([offsets[0], offsets.at(-1)]).toEqual([0, 1]);
      }
  });
});

test("the slanted edges are drawn as at rest where the turn starts and ends, thinner where the lid is seen deep", () => {
  const frames = edgeFrames("top", "last");
  for (const at of [frames[0]!, frames.at(-1)!]) {
    expect(Number(at["--edge-along"])).toBeCloseTo(1, 2);
    expect(Number(at["--edge-away"])).toBeCloseTo(1, 2);
  }
  expect(Number(frames[Math.floor(frames.length / 2)]!["--edge-along"])).toBeLessThan(0.5);
});

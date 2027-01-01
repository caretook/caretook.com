import type { GuideAsker } from "./displayGuideRun";

import { expect, test } from "vitest";
import { inTurn, readGuide, sharpness } from "./displayGuideRun";

// The camera guide's read of two cuts, with a stand-in reader whose answers depend on the cut it holds. Every
// number is made up.

const WIDE = new Blob(["wide"]);
const TIGHT = new Blob(["tight"]);
const KINDS = ["cuff", "oximeter", "thermometer", "scale"] as const;

const asker = (says: (cut: Blob, what: "kind" | "list") => string | null) => {
  let holds: Blob | null = null;
  const asked: string[] = [];
  let clock = 0;
  const stand: GuideAsker = {
    hold: (picture) => ((holds = picture), Promise.resolve(true)),
    ask: (what) => {
      asked.push(`${holds === WIDE ? "wide" : "tight"}:${what}`);
      clock += 2;
      return Promise.resolve(says(holds!, what));
    },
    drop: () => ((holds = null), Promise.resolve()),
    now: () => clock,
  };
  return { stand, asked };
};

test("the device is the wide cut's and the numbers the tight cut's, every answer kept with its seconds", async () => {
  // The screen alone looks like another device: only the wide cut names it right.
  const { stand, asked } = asker((cut, what) =>
    what === "kind" ? (cut === WIDE ? "scale" : "thermometer") : "148.6\nlb",
  );
  const { said, read } = await readGuide(stand, { wide: WIDE, tight: TIGHT }, KINDS);
  expect(asked).toEqual([
    "wide:kind",
    "wide:kind",
    "tight:kind",
    "tight:kind",
    "tight:list",
    "tight:list",
    "tight:list",
  ]);
  expect(said.readAs).toBe("scale");
  expect(said.listRuns).toHaveLength(3);
  expect(said.listRuns[0]).toEqual({ text: "148.6\nlb", seconds: 2 });
  expect(read).toMatchObject({ kind: "scale", named: { values: { weight: 148.6 } } });
});

test("with no wide cut the tight cut says the device; a kind not read here, or no list answer, reads nothing", async () => {
  const cuff = asker((_cut, what) => (what === "kind" ? "cuff" : "121\n79\n66"));
  const whole = await readGuide(cuff.stand, { tight: TIGHT }, KINDS);
  expect(cuff.asked.filter((one) => one.startsWith("wide"))).toEqual([]);
  expect(whole.read).toMatchObject({ kind: "cuff", named: { values: { systolic: 121, diastolic: 79 } } });

  const off = await readGuide(cuff.stand, { tight: TIGHT }, ["oximeter"]);
  expect(off.read).toEqual({ kind: null, answers: [] });

  const silent = asker((_cut, what) => (what === "kind" ? "cuff" : null));
  const none = await readGuide(silent.stand, { wide: WIDE, tight: TIGHT }, KINDS);
  expect(none.read).toEqual({ failed: true });
  expect(none.said.listRuns.every((one) => "failed" in one)).toBe(true);
});

test("a picture with hard edges scores sharper than the same picture smoothed", () => {
  const [width, height] = [16, 16];
  const hard = Uint8Array.from({ length: width * height }, (_, at) => ((at % width) % 4 < 2 ? 0 : 255));
  const soft = Uint8Array.from({ length: width * height }, (_, at) => 96 + ((at % width) % 4) * 20);
  expect(sharpness(hard, width, height)).toBeGreaterThan(sharpness(soft, width, height) * 10);
  expect(sharpness(new Uint8Array(4), 2, 2)).toBe(0);
});

test("reads asked from two openings of the guide never overlap, and a failed one holds up none (B-3967)", async () => {
  const steps: string[] = [];
  let free = () => {};
  const held = new Promise<void>((done) => (free = done));
  // The first opening's read is still on its way when the guide is left and opened again.
  const first = inTurn(async () => {
    steps.push("first holds");
    await held;
    steps.push("first drops");
    throw new Error("the phone gave up");
  });
  const second = inTurn(() => {
    steps.push("second holds");
    return Promise.resolve("read");
  });
  await Promise.resolve();
  expect(steps).toEqual(["first holds"]);
  free();
  await expect(first).rejects.toThrow("gave up");
  expect(await second).toBe("read");
  expect(steps).toEqual(["first holds", "first drops", "second holds"]);
});

import { expect, test } from "vitest";
import { render } from "vitest-browser-react";

import { MedicineTurn } from "./MedicineTurn";

const drawn = () => document.querySelector<HTMLElement>("[data-medicine-turn]")!;
const spins = () => [...drawn().children].flatMap((layer) => layer.getAnimations());

test("a turning medicine rests on its facts, then goes to its front and stands there", async () => {
  await render(<MedicineTurn kind="box" className="w-46" />);
  expect(drawn().dataset.front).toBe("first");
  expect(spins()).toEqual([]);
  await expect.poll(() => spins().length).toBeGreaterThan(0);
  spins().forEach((one) => one.finish());
  await expect.poll(() => drawn().dataset.front).toBe("last");
  // The spin is let go: what stands is the plain drawing.
  expect(spins()).toEqual([]);
});

test("a given face stands, and never turns", async () => {
  const { rerender } = await render(<MedicineTurn kind="jar" face="front" />);
  expect(drawn().dataset.front).toBe("last");
  await rerender(<MedicineTurn kind="jar" face="facts" />);
  expect(drawn().dataset.front).toBe("first");
  expect(spins()).toEqual([]);
});

test("a box shows one side at rest, to the right of whichever face is to the front", async () => {
  const { rerender } = await render(<MedicineTurn kind="box" face="facts" />);
  // The side, its two edges, the lid, the face and the corners: each once, and none of them moved but the lid.
  const shown = () => [...drawn().children].filter((layer) => getComputedStyle(layer).opacity !== "0");
  expect(shown()).toHaveLength(6);
  await rerender(<MedicineTurn kind="box" face="front" />);
  expect(shown()).toHaveLength(6);
  for (const face of ["facts", "front"] as const) {
    await rerender(<MedicineTurn kind="box" face={face} />);
    const middle = drawn().getBoundingClientRect().left + drawn().clientWidth / 2;
    const side = shown()[0]!.querySelector("path")!.getBoundingClientRect();
    expect(side.left, face).toBeGreaterThan(middle);
  }
});

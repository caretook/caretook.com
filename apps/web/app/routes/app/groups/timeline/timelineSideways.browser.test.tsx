import type { Fixture } from "../../../../../test/fixtures";

import { afterEach, describe, expect, test } from "vitest";
import { cdp, page } from "vitest/browser";
import { found, waitUntil } from "../../../../../test/found";
import { at, fx, series, todo } from "../../../../../test/fixtures";
import { frames, openTimeline, rows, setView, world } from "./timelineWorld";

// B-1381: at phone widths the timeline never scrolls sideways. A repeating
// event or todo with a long title in the Today card (collapsed, as every load
// starts) used to widen the page: its "Repeats" for screen readers escaped the
// line that cuts the title off. The day headings' bands still reach the window's edges.

const LONG = "Senior center exercise class with the whole Thursday morning walking group by the lake";
const UNBROKEN = "Pneumonoultramicroscopicsilicovolcanoconiosis".repeat(4);
const tomorrow = () => new Date(Date.now() + 24 * 3_600_000).toISOString();
const WIDTHS = [320, 360, 375, 402, 430];

const visits = series({ title: LONG });
const nextVisit = (title: string) =>
  fx.event({ title, occurredAt: tomorrow(), seriesId: visits.id, seriesDay: tomorrow().slice(0, 10) });
const dueTodo = (title: string) => todo({ title, dueOn: "2027-06-08", repeatRule: "FREQ=DAILY;INTERVAL=1" });
const provider = fx.provider({ name: UNBROKEN });
const event = fx.event({ title: UNBROKEN, occurredAt: at(), text: UNBROKEN });
const UNBROKEN_ROWS: Fixture[] = [
  fx.person({ name: UNBROKEN, role: "caretaker" }),
  provider,
  event,
  fx.link(event.id, provider.id),
  fx.note({ occurredAt: at(), text: `https://example.com/${UNBROKEN}` }),
  fx.symptom({ name: UNBROKEN, occurredAt: at(), severity: 3 }),
];

const mark = (row: string) =>
  document.querySelector<HTMLElement>(`[data-today-row="${row}"] [data-repeat-mark] .sr-only`);

/** Each width's sideways room (0: none), and where a scroll to the right ends up. */
const sideways = async () => {
  const result: Record<number, [number, number]> = {};
  const root = document.documentElement;
  for (const width of WIDTHS) {
    await page.viewport(width, 874);
    await frames();
    window.scrollTo(600, window.scrollY);
    result[width] = [root.scrollWidth - root.clientWidth, window.scrollX];
    window.scrollTo(0, window.scrollY);
  }
  return result;
};
const NONE = Object.fromEntries(WIDTHS.map((width) => [width, [0, 0]]));

afterEach(async () => {
  window.scrollTo(0, 0);
  await page.viewport(420, 900);
});

describe("no sideways scroll at phone widths", () => {
  test.each([
    ["the next visit of a repeating event", "appointment", LONG],
    ["the next visit, unbroken,", "appointment", UNBROKEN],
    ["a repeating todo", "todos", LONG],
    ["a repeating todo, unbroken,", "todos", UNBROKEN],
  ])("%s with a long title in the Today card", async (_, row, title) => {
    const item = row === "todos" ? [dueTodo(title)] : [visits, nextVisit(title)];
    const device = await openTimeline({ fixtures: [...world(6), ...item], frame: true });
    // The card is there with the mark, still read to a screen reader.
    await found(() => mark(row));
    await device.settle();
    expect(await sideways()).toEqual(NONE);
  });

  test.each(["Condensed", "Full"] as const)("%s: wrapped rows, long names and unbroken text", async (to) => {
    const device = await openTimeline({
      fixtures: [...world(6), ...UNBROKEN_ROWS, visits, nextVisit(LONG), dueTodo(LONG)],
      frame: true,
    });
    await waitUntil(() => rows().length > 0, "the rows");
    await setView(to);
    await found(() => mark("appointment"));
    await device.settle();
    expect(await sideways()).toEqual(NONE);
  });
});

const devtools = () =>
  cdp() as unknown as { send: (method: string, params: object) => Promise<{ data: string }> };

/** The colour painted at points of this window, read from a capture of the tab (its frame sits inside, perhaps scaled). */
const pixels = async (points: [number, number][]) => {
  const frame = window.frameElement?.getBoundingClientRect();
  if (!frame) throw new Error("no test frame");
  const { data } = await devtools().send("Page.captureScreenshot", { format: "png" });
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
  const scale = image.width / window.parent.innerWidth;
  const zoom = frame.width / window.innerWidth;
  const context = new OffscreenCanvas(image.width, image.height).getContext("2d");
  if (!context) throw new Error("no 2d canvas");
  context.drawImage(image, 0, 0);
  return points.map(([x, y]) => {
    const at = [(frame.left + x * zoom) * scale, (frame.top + y * zoom) * scale] as const;
    return [...context.getImageData(Math.floor(at[0]), Math.floor(at[1]), 1, 1).data].slice(0, 3).join(",");
  });
};

test("a day's heading sticks under the header, and its band paints to both edges of the window", async () => {
  await page.viewport(402, 874);
  await openTimeline({ fixtures: world(60), frame: true });
  await waitUntil(() => rows().length > 20, "the rows");
  const headings = () => [...document.querySelectorAll<HTMLElement>("[data-day-header]")];
  // A page colour the band isn't, so the band shows against it.
  document.body.style.backgroundColor = "rgb(255, 0, 0)";
  try {
    const second = await found(() => headings()[1]);
    window.scrollTo(0, second.getBoundingClientRect().top + window.scrollY + 40);
    const header = await found(() => document.querySelector("[data-app-header]"));
    await waitUntil(
      () => Math.abs(second.getBoundingClientRect().top - header.getBoundingClientRect().bottom) < 1.5,
      "the heading to stick",
    );
    const band = second.getBoundingClientRect();
    const middle = band.top + band.height / 2;
    const below = band.bottom + 4;
    const right = document.documentElement.clientWidth - 2;
    const [bandLeft, bandRight, pageLeft, pageRight] = await pixels([
      [1, middle],
      [right, middle],
      [1, below],
      [right, below],
    ]);
    expect([pageLeft, pageRight]).toEqual(["255,0,0", "255,0,0"]);
    expect(bandLeft).not.toBe("255,0,0");
    expect(bandRight).toBe(bandLeft);
  } finally {
    document.body.style.backgroundColor = "";
  }
});

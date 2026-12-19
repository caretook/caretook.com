import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { found } from "../../../../../test/found";
import { openTimeline, rowWith, TIMELINE_URL as T } from "./timelineWorld";

// The nutrition sheet's portion: one row of five short boxes on a narrow phone, each named in full.

const NAMES = ["Ate none", "Ate a quarter", "Ate half", "Ate three quarters", "Ate all"];
const sheet = () => document.querySelector<HTMLElement>("[data-sheet=panel]");
const radio = (name: string) => page.getByRole("radio", { name, exact: true });
const boxOf = (name: string) => radio(name).element().closest("label")!;

const open = () => openTimeline({ url: `${T}/new/nutrition`, role: "caretaker", fixtures: [], width: 320 });

describe("the portion boxes", () => {
  test("at 320px five short boxes share one row, each at least 44px high and named in full", async () => {
    await open();
    await expect.element(radio("Ate half")).toBeInTheDocument();
    const boxes = NAMES.map(boxOf);
    expect(boxes.map((box) => box.textContent)).toEqual(["None", "¼", "½", "¾", "All"]);
    const rects = boxes.map((box) => box.getBoundingClientRect());
    expect(new Set(rects.map((r) => r.top)).size).toBe(1);
    expect(Math.min(...rects.map((r) => r.height))).toBeGreaterThanOrEqual(44);
    for (const box of boxes) expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth);
    const panel = sheet()!;
    expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth);
  });

  test("a tapped box saves its portion, and the row says it in full", async () => {
    const device = await open();
    await userEvent.fill(
      await found(() => document.querySelector<HTMLInputElement>('input[name="title"]')),
      "Fictional soup",
    );
    await userEvent.click(radio("Ate half"));
    await userEvent.click(
      await found(() => document.querySelector<HTMLElement>('form button[type="submit"]')),
    );
    await expect.poll(sheet).toBeNull();
    await expect.poll(() => rowWith("Fictional soup")?.textContent).toContain("Ate half");
    expect(
      await device.query("SELECT json_extract(details, '$.portion') AS portion FROM timeline_entry"),
    ).toEqual([{ portion: "half" }]);
  });
});

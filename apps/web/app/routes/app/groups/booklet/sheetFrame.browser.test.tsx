import type { SheetRect } from "~/lib/booklet/sheetMap";

import { afterEach, expect, test, vi } from "vitest";
import { commands, page, userEvent } from "vitest/browser";
import { sheetSide } from "~/lib/booklet/sheetMap";
import { renderWithDevice } from "../../../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import * as booklet from "./route";
import { SHEET_SCALE } from "./WriteIn";

// A sheet's corner marks and codes, which a photo of it is placed by: where the map has them, and nothing else on
// the sheet moves for them.

const LONG_NAME = "Bartholomew Example ".repeat(8).trim();
const open = (pages: string) =>
  renderWithDevice({
    route: { path: "/app/groups/:groupId/booklet", module: booklet },
    url: `/app/groups/${TEST_GROUP.id}/booklet?pages=${pages}`,
    role: "owner",
    bareDevice: true,
    fixtures: [
      fx.group(),
      fx.recipient({ preferredName: LONG_NAME }),
      fx.member({ userId: TEST_USER.id, role: "owner" }),
    ],
  });
const frames = () => [...document.querySelectorAll<HTMLElement>("main [data-sheet-frame]")];

/** A unit of the map on the sheet as it prints, in CSS pixels; the sheet starts at its corner marks. */
const UNIT = SHEET_SCALE / 2;
const CORNER = 73.34;
const HALF_MM = 96 / 25.4 / 2;
const expectAt = (el: Element, rect: SheetRect, frame: Element) => {
  const [at, from] = [el.getBoundingClientRect(), frame.getBoundingClientRect()];
  expect(Math.abs(at.left - from.left - (rect.x - CORNER) * UNIT)).toBeLessThan(HALF_MM);
  expect(Math.abs(at.top - from.top - (rect.y - CORNER) * UNIT)).toBeLessThan(HALF_MM);
  expect(Math.abs(at.width - rect.width * UNIT)).toBeLessThan(HALF_MM);
  expect(Math.abs(at.height - rect.height * UNIT)).toBeLessThan(HALF_MM);
};
/** Where everything but the marks and codes stands on its sheet. */
const places = () =>
  frames().map((frame) => {
    const from = frame.getBoundingClientRect();
    return [...frame.querySelectorAll("*")]
      .filter((el) => !el.closest("[data-sheet-mark], [data-sheet-code], [data-sheet-code-text]"))
      .filter((el) => el !== frame.firstElementChild && !el.querySelector("[data-sheet-code]"))
      .map((el) => {
        const { left, top, width, height } = el.getBoundingClientRect();
        return [left - from.left, top - from.top, width, height].map(Math.round).join();
      });
  });

afterEach(async () => {
  await commands.media(null);
  vi.restoreAllMocks();
});

test("each mark and code stands at its place in the map, one mark solid by the side; before a print there are none, and nothing else stands elsewhere", async () => {
  await open("timeline,todos");
  await expect.poll(() => frames().length).toBe(3);
  await commands.media("print");
  const before = places();
  expect(document.querySelector("[data-sheet-mark], [data-sheet-code], [data-sheet-code-text]")).toBeNull();

  await commands.media(null);
  const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
  await userEvent.click(page.getByRole("button", { name: "Print" }));
  await expect.poll(() => print.mock.calls.length).toBe(1);
  await commands.media("print");
  expect(places()).toEqual(before);

  for (const frame of frames()) {
    const side = sheetSide(frame.dataset.timelineSide === "back" ? "back" : "front");
    for (const { corner, rect } of side.marks)
      expectAt(frame.querySelector(`[data-sheet-mark="${corner}"]`)!, rect, frame);
    expect(
      [...frame.querySelectorAll<HTMLElement>("[data-sheet-mark][data-solid]")].map(
        (el) => el.dataset.sheetMark,
      ),
    ).toEqual([side.side === "front" ? "topLeft" : "topRight"]);
    const codes = [...frame.querySelectorAll("[data-sheet-code]")];
    expect(codes).toHaveLength(2);
    for (const [i, code] of codes.entries()) expectAt(code, side.codes[i]!, frame);
    // Both say the same, and a person reads it beside each.
    const [text, other] = codes.map((code) => code.getAttribute("data-sheet-code")!);
    expect(other).toBe(text);
    const letters = [...frame.querySelectorAll("[data-sheet-code-text]")];
    expect(letters).toHaveLength(2);
    for (const one of letters) expect(one.textContent).toContain(`${text!.slice(0, 4)}-${text!.slice(4, 8)}`);
  }
});

test("a very long name ends in an ellipsis, short of the code", async () => {
  await open("timeline");
  await expect.poll(() => frames().length).toBe(2);
  await commands.media("print");
  for (const frame of frames()) {
    const line = frame.querySelector("[data-booklet-field=recipient]")!.parentElement!;
    expect(line.scrollWidth).toBeGreaterThan(line.clientWidth);
    const code = sheetSide(frame.dataset.timelineSide as "front" | "back").codes[0]!;
    expect(line.getBoundingClientRect().right - frame.getBoundingClientRect().left).toBeLessThan(
      (code.x - CORNER - 190) * UNIT,
    );
  }
});

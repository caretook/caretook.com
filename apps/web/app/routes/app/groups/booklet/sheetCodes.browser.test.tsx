import type { GroupRole } from "../../../../../test/fixtures";

import { printedTimelineZSchema, printedTodosZSchema, symptomTypeId } from "@caretook/data/schema";
import { afterEach, describe, expect, test, vi } from "vitest";
import { commands, page, userEvent } from "vitest/browser";
import { cacheSettings } from "~/lib/app-shell/me";
import { parseJson } from "~/lib/core/json";
import { renderWithDevice } from "../../../../../test/device";
import { at, fx, hoursAgo, symptomType, TEST_GROUP, TEST_USER, todo } from "../../../../../test/fixtures";
import { getByCss } from "../../../../../test/locators";
import * as booklet from "./route";

// Each press of Print: a new code a page, its record saved with what the page shows, and the code on the page before
// the print is called. All names are made up.

const id = (n: number) => `7c1d2e30-5a6b-4c7d-8e9f-0a1b2c3d${String(n).padStart(4, "0")}`;
const BEN = id(90);
const WORLD = [
  fx.person({ id: BEN, name: "Ben Ortiz", role: "caretaker" }),
  ...["Pain", "Rash", "Dizziness", "Swelling"].map((name) => symptomType(name)),
  fx.symptom({ name: "Rash", occurredAt: hoursAgo(2) }),
  todo({ id: id(1), title: "Book the eye exam" }),
  todo({ id: id(2), title: "Pick up the walker" }),
];

const onPage = () =>
  [...document.querySelectorAll("main [data-sheet-frame]")].map(
    (frame) => frame.querySelector("[data-sheet-code]")?.getAttribute("data-sheet-code") ?? null,
  );
/** A drawing of the sheets for a print, by Print or by the browser's own menu. */
const draw = () => {
  window.dispatchEvent(new Event("beforeprint"));
  printed.push(onPage());
  window.dispatchEvent(new Event("afterprint"));
};
/** What was on the page at each drawing: a code a frame, in order; null for a frame without. */
const printed: (string | null)[][] = [];

type Row = { kind: string; code: string; layout_version: number; shown: string; created_by: string };
const open = async (pages = "todos,timeline", role: GroupRole = "owner") => {
  const print = vi.spyOn(window, "print").mockImplementation(draw);
  const device = await renderWithDevice({
    route: { path: "/app/groups/:groupId/booklet", module: booklet },
    url: `/app/groups/${TEST_GROUP.id}/booklet?pages=${pages}`,
    role,
    bareDevice: true,
    fixtures: [fx.group(), fx.recipient(), fx.member({ userId: TEST_USER.id, role }), WORLD],
  });
  await expect.element(printButton()).toBeEnabled();
  return { device, print, records: () => device.query<Row>("SELECT * FROM printed_sheet ORDER BY kind") };
};
const printButton = () => page.getByRole("button", { name: "Print" });
const pressPrint = async (times: number) => {
  await userEvent.click(printButton());
  await expect.poll(() => printed.length).toBe(times);
};
const NO_CODES = "These sheets printed without their scan codes.";
const said = () => document.querySelector("main [data-booklet-controls]")?.textContent ?? "";

afterEach(async () => {
  printed.length = 0;
  vi.restoreAllMocks();
  await commands.media(null);
  cacheSettings(TEST_USER.id, { units: { temperature: "f" } });
});

describe("the codes of a print", () => {
  test("none before Print; each Print saves a record a page under new codes, on the page as the print is called", async () => {
    const { records } = await open();
    expect(onPage()).toEqual([null, null, null]);
    expect(await records()).toEqual([]);

    await pressPrint(1);
    const first = await records();
    expect(first.map(({ kind }) => kind).sort()).toEqual(["timeline", "todos"]);
    const codeOf = (kind: string, of = first) => of.find((one) => one.kind === kind)!.code;
    const [todos, timeline] = [codeOf("todos"), codeOf("timeline")];
    expect(printed[0]).toEqual([todos, timeline, `${timeline}-B`]);
    expect(said()).not.toContain(NO_CODES);

    await expect.element(printButton()).toBeEnabled();
    await pressPrint(2);
    const all = await records();
    expect(new Set(all.map(({ code }) => code)).size).toBe(4);
    const next = all.filter(({ code }) => code !== todos && code !== timeline);
    const nextTimeline = codeOf("timeline", next);
    expect(printed[1]).toEqual([codeOf("todos", next), nextTimeline, `${nextTimeline}-B`]);
  });

  test("the browser's own print after Print's has no codes, by its menu or once back on the page", async () => {
    const { records } = await open();
    await pressPrint(1);
    expect(printed[0]).not.toContain(null);
    draw();
    expect(printed[1]).toEqual([null, null, null]);

    await expect.element(printButton()).toBeEnabled();
    await pressPrint(3);
    expect(printed[2]).not.toContain(null);
    await expect
      .poll(async () => (await userEvent.keyboard("{Shift}"), onPage()))
      .toEqual([null, null, null]);
    expect(await records()).toHaveLength(4);
    expect(said()).not.toContain(NO_CODES);
  });

  test("on a phone whose print draws the sheets before it returns, a touch within a second leaves the codes", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Linux; Android 14; Pixel 8)");
    await open();
    await pressPrint(1);
    window.dispatchEvent(new Event("pointerdown"));
    draw();
    expect(printed[1]).toEqual(printed[0]);
    expect(printed[1]).not.toContain(null);
    await expect
      .poll(() => (window.dispatchEvent(new Event("pointerdown")), onPage()))
      .toEqual([null, null, null]);
  });

  test("on a phone a touch before the sheets are drawn leaves the codes, and so does other paper in its dialog", async () => {
    const { print } = await open();
    // Its print returns at once, and draws the sheets later.
    print.mockImplementation(() => undefined);
    await userEvent.click(printButton());
    await expect.poll(() => print.mock.calls.length).toBe(1);
    const touch = () => window.dispatchEvent(new Event("pointerdown"));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      vi.advanceTimersByTime(5000);
      touch();
      draw();
      touch();
      vi.advanceTimersByTime(1100);
      draw();
      expect(printed).toHaveLength(2);
      expect(printed[0]).not.toContain(null);
      expect(printed[1]).toEqual(printed[0]);
      touch();
      expect(onPage()).toEqual([null, null, null]);
    } finally {
      vi.useRealTimers();
    }
  });

  test("all unticked right after a print, then ticked again: the sheets come back without its codes", async () => {
    await open();
    await pressPrint(1);
    // By script: no touch that would take them off.
    const pickAll = () => document.querySelector<HTMLElement>("main [data-booklet-pick-all]")?.click();
    pickAll();
    await expect.poll(onPage).toEqual([]);
    pickAll();
    await expect.poll(() => onPage().length).toBeGreaterThan(0);
    expect(onPage().filter(Boolean)).toEqual([]);
  });

  test("the record is what the sheets show: symptoms and pain, vitals and the unit, initials, check-ins, each to-do's row", async () => {
    cacheSettings(TEST_USER.id, { units: { temperature: "c" } });
    const { records } = await open();
    await pressPrint(1);
    const rows = await records();
    const shownOf = (kind: string) => parseJson(rows.find((one) => one.kind === kind)!.shown);

    const timeline = printedTimelineZSchema.parse(shownOf("timeline"));
    const names = [
      ...document.querySelectorAll(
        "[data-timeline-side=back] [data-timeline-checkin='4'] [data-sheet-symptom]",
      ),
    ];
    expect(timeline.symptoms.map(({ name, box }) => [name, box])).toEqual([
      ...names.map((name) => [name.textContent, "square"]),
      ["Pain", "scale"],
    ]);
    const own = (name: string) => symptomTypeId(TEST_GROUP.id, name);
    // Nausea and shortness of breath are not in this group's catalog.
    expect(timeline.symptoms.map(({ typeId }) => typeId)).toEqual([
      own("Rash"),
      own("Dizziness"),
      null,
      null,
      own("Pain"),
    ]);
    expect(timeline.vitals).toEqual([
      { type: "bloodPressure", unit: null },
      { type: "temperature", unit: "c" },
      { type: "spo2", unit: null },
      { type: "sleep", unit: null },
    ]);
    const people = [
      ...document.querySelectorAll<HTMLElement>("[data-timeline-side=front] [data-sheet-person]"),
    ];
    expect(timeline.people).toHaveLength(2);
    expect(timeline.people.map(({ userId, initials }) => `${userId} ${initials}`)).toEqual(
      people.map((one) => `${one.dataset.sheetPerson} ${one.textContent.trim().split(" ")[0]}`),
    );
    expect(
      timeline.sides.map(({ side, checkIns, handoff, newTodos }) => [
        side,
        checkIns.length,
        handoff,
        newTodos,
      ]),
    ).toEqual([
      ["front", 3, true, 3],
      ["back", 4, false, 0],
    ]);

    const todos = printedTodosZSchema.parse(shownOf("todos"));
    expect(todos.sheets).toHaveLength(1);
    const drawn = [...document.querySelectorAll<HTMLElement>("[data-booklet-todo]")];
    const placed = todos.sheets[0]!.rows;
    expect(placed.map(({ todoId }) => todoId)).toEqual(drawn.map((row) => row.dataset.bookletTodo));
    // Down the sheet as the record says, in the map's units.
    const [a, b] = drawn.map((row) => row.getBoundingClientRect());
    const step = (one?: { top: number; height: number }, next?: { top: number }) =>
      one && next ? (next.top - one.top) / one.height : Number.NaN;
    expect(step(a, b)).toBeCloseTo(step(placed[0], placed[1]), 1);
  });

  test("only the ticked pages get one; a viewer's print saves its record too", async () => {
    const { records } = await open("timeline", "viewer");
    await pressPrint(1);
    const rows = await records();
    expect(rows.map(({ kind, created_by }) => [kind, created_by])).toEqual([["timeline", TEST_USER.id]]);
    expect(printed[0]).toEqual([rows[0]!.code, `${rows[0]!.code}-B`]);
  });

  test("a to-do done since takes the to-do list's code off, and leaves the Timeline's", async () => {
    const { device } = await open();
    await pressPrint(1);
    await device.sync([
      todo({
        id: id(2),
        title: "Pick up the walker",
        doneAt: at(new Date("2026-01-01T12:00:00Z")),
        doneBy: TEST_USER.id,
      }),
    ]);
    await expect.poll(() => onPage()[0]).toBeNull();
    const [, ...sides] = printed[0] ?? [];
    expect(onPage().slice(1)).toEqual(sides);
  });

  test("a record that can't be saved: the sheets print without codes, and the page says so; the next print has them", async () => {
    const { device, records } = await open();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const refused = vi
      .spyOn(device.db.drizzle, "transaction")
      .mockImplementation(() => Promise.reject(new Error("the disk is full")));
    await pressPrint(1);
    expect(printed[0]).toEqual([null, null, null]);
    expect(await records()).toEqual([]);
    await expect.poll(said).toContain(NO_CODES);

    refused.mockRestore();
    await expect.element(printButton()).toBeEnabled();
    await pressPrint(2);
    expect(printed[1]).toHaveLength(3);
    expect(printed[1]).not.toContain(null);
    expect(said()).not.toContain(NO_CODES);
  });

  test("a to-do done while the codes are saved: its sheet prints without one, and the page says so", async () => {
    const { device } = await open();
    const { drizzle } = device.db;
    const save = drizzle.transaction.bind(drizzle);
    let go = () => {};
    const held = new Promise<void>((resolve) => (go = resolve));
    const saving = vi
      .spyOn(drizzle, "transaction")
      .mockImplementation(async (...args) => (await held, save(...args)));
    await userEvent.click(printButton());
    await expect.poll(() => saving.mock.calls.length).toBe(1);
    await device.sync([
      todo({
        id: id(2),
        title: "Pick up the walker",
        doneAt: at(new Date("2026-01-01T12:00:00Z")),
        doneBy: TEST_USER.id,
      }),
    ]);
    await expect.poll(() => document.querySelectorAll("[data-booklet-todo]").length).toBe(1);
    go();
    await expect.poll(() => printed.length).toBe(1);
    expect(printed[0]?.map((code) => code !== null)).toEqual([false, true, true]);
    await expect.poll(said).toContain(NO_CODES);
  });

  test("left while the codes are made: nothing prints", async () => {
    const { device, print } = await open();
    let save = () => {};
    const saving = vi
      .spyOn(device.db.drizzle, "transaction")
      .mockImplementation(() => new Promise<never>((resolve) => (save = () => resolve(undefined as never))));
    await userEvent.click(printButton());
    await expect.poll(() => saving.mock.calls.length).toBe(1);
    await device.screen.unmount();
    save();
    await device.settle();
    expect(print).not.toHaveBeenCalled();
  });

  test("with neither page ticked, Print prints straight from the tap and saves nothing", async () => {
    const { print, records } = await open("front");
    (printButton().element() as HTMLButtonElement).click();
    expect(print).toHaveBeenCalledOnce();
    expect(await records()).toEqual([]);
  });

  test("all unticked while the codes are made: nothing prints", async () => {
    const { device, print } = await open();
    let save = () => {};
    const saving = vi
      .spyOn(device.db.drizzle, "transaction")
      .mockImplementation(() => new Promise<never>((resolve) => (save = () => resolve(undefined as never))));
    await userEvent.click(printButton());
    await expect.poll(() => saving.mock.calls.length).toBe(1);
    // A second press meanwhile is nothing.
    await expect.element(printButton()).toBeDisabled();
    await userEvent.click(getByCss("main [data-booklet-pick-all]"));
    save();
    await expect.poll(() => document.querySelectorAll("[data-sheet-frame]").length).toBe(0);
    await device.settle();
    expect(print).not.toHaveBeenCalled();
  });

  test("all unticked while the codes are saved, then ticked again: the sheets have no codes", async () => {
    const { device, print, records } = await open();
    const { drizzle } = device.db;
    const save = drizzle.transaction.bind(drizzle);
    let go = () => {};
    const held = new Promise<void>((resolve) => (go = resolve));
    const saving = vi
      .spyOn(drizzle, "transaction")
      .mockImplementation(async (...args) => (await held, save(...args)));
    await userEvent.click(printButton());
    await expect.poll(() => saving.mock.calls.length).toBe(1);
    await userEvent.click(getByCss("main [data-booklet-pick-all]"));
    go();
    await expect.poll(async () => (await records()).length).toBe(2);
    await device.settle();
    await userEvent.click(getByCss("main [data-booklet-pick-all]"));
    await expect.poll(() => onPage().length).toBeGreaterThan(0);
    expect(onPage().filter(Boolean)).toEqual([]);
    expect(print).not.toHaveBeenCalled();
  });
});

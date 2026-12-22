import type { DoseRow } from "../medicationWorld";
import type { PassTimingChoice } from "./passActions";

import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { fixClock, found } from "../../../../../../test/found";
import { renderWithDevice } from "../../../../../../test/device";
import { fx, medicationPass, recipientHome, TEST_TIME_ZONE } from "../../../../../../test/fixtures";
import { pickTime } from "../../../../../../test/timeSelect";
import { requiredLabels } from "../../../../../../test/required";
import { currentHourTime } from "~/lib/core/timeOfDay";
import { FIELD } from "~/lib/medications/medicationFormData";
import { clearUndo } from "~/lib/medications/passUndo";
import {
  CLOCK,
  clockAt,
  clockMoment,
  DOSES_SQL,
  EVENING,
  LIST,
  MEDICATION_ROUTES,
  menuItem,
  MORNING,
  nextDose,
  nextDosePart,
  OPEN_DIALOG,
  PASSES,
  plain,
  typeNextDose,
} from "../medicationWorld";
import { refuse } from "~/lib/core/api";
import * as newPassSheet from "./new/route";
import { PASS_FIELD } from "./passActions";
import { dayInZone, timeInZone, zonedInstant } from "@caretook/data/domain";
import { clockText } from "@caretook/data/domain";
import { common } from "@caretook/data/i18n";
import { textOf } from "~/lib/i18n/text";
import { activeWords } from "~/lib/i18n/useWords";
import { applyLanguage } from "~/lib/i18n/language";
import { PASS_REWRITE_METADATA, passOtherSlotsIssue, passTimingText } from "@caretook/data/schema";
import { textContrast } from "@caretook/ui/test";

// The Passes tab (B-424; medications.mjs's passes steps): the group's passes
// in order with the medications in each, under the Medications header; a
// writer adds one through the header's `+` (Pass, the add-pass sheet; a
// taken name refused, any case), retimes it (every medication moves with it,
// and one passMoved entry says so; the list stays by time, then name, with
// no Move up or Move down, B-701), renames it and deletes it (at once, the
// medications keeping the time, with no change entries, then "Deleted:
// <name>" with Undo, which brings it back with its medications on it, each
// unless edited since, the kept schedules in its upload); a retime from another device shows without a reload; a
// viewer reads it with no controls, and the add-pass sheet's URL sends a
// viewer or a full group to the tab. The device never connects, so every
// write here is the offline one too. The pass rules are
// medicationPass.test.ts's; the service's retime and delete are
// medicationPass.int.test.ts's and syncPasses.int.test.ts's. Each card
// shows today's state, and a writer logs a pass from it (Given all, then
// Undo here, B-700), on a fixed clock as Schedule's are (today.browser.test.tsx
// has Given all's rules); a medication given twice in it today is called out
// as on Today, to viewers too (B-784; doubleDose.browser.test.tsx has Today's
// and the medication page's). The tabs and
// the `+` menu from each tab are tabs.browser.test.tsx's.

const NEW_PASS = `${PASSES}/new`;

const LISINOPRIL = fx.medication({
  name: "Lisinopril",
  strength: "10 mg",
  schedule: { type: "scheduled", slots: [{ passId: MORNING.id }] },
});
const METFORMIN = fx.medication({
  name: "Metformin",
  strength: "500 mg",
  schedule: { type: "scheduled", slots: [{ passId: MORNING.id }, { passId: EVENING.id }] },
});

const open = (
  options: {
    role?: "caretaker" | "viewer";
    url?: string;
    extra?: unknown[];
    theme?: "light" | "dark";
    width?: number;
  } = {},
) =>
  renderWithDevice({
    route: MEDICATION_ROUTES,
    url: options.url ?? PASSES,
    role: options.role ?? "caretaker",
    theme: options.theme,
    width: options.width,
    fixtures: [MORNING, EVENING, LISINOPRIL, METFORMIN, ...((options.extra ?? []) as [])],
  });

/** Six more passes: with Morning and Evening, the group's 8. */
const SIX_MORE = ["Noon", "Afternoon", "Supper", "Bedtime", "Night", "Late"].map((name, i) =>
  medicationPass({ name, time: `${String(9 + i).padStart(2, "0")}:30`, sortOrder: 2 + i }),
);

const rows = () => [...document.querySelectorAll<HTMLElement>("main [data-passes] > li")];
/** The screen's passes as "Name HH:MM", in order. */
const passList = () =>
  rows().map(
    (li) =>
      `${li.querySelector("[data-pass-name]")?.textContent} ${li.querySelector<HTMLTimeElement>("[data-pass-time]")?.dateTime}`,
  );
const row = (name: string) => rows().find((li) => li.querySelector("[data-pass-name]")?.textContent === name);
const medsIn = (name: string) =>
  [...(row(name)?.querySelectorAll("[data-pass-medication]") ?? [])].map(plain);
const FORM = () => document.querySelector<HTMLFormElement>("[role=dialog] [data-pass-form]");
const input = (name: string) => FORM()!.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
const description = () =>
  document.querySelector<HTMLElement>("main [data-passes-description]")?.textContent ?? null;

const fillForm = async ({ name, time }: { name?: string; time?: string }) => {
  await expect.poll(FORM).toBeTruthy();
  if (name !== undefined) await userEvent.fill(input("name"), name);
  if (time !== undefined) await pickTime(() => input("time"), time);
  await userEvent.click(await found(() => FORM()?.querySelector('button[type="submit"]')));
};
/** The header's `+`, then Pass: the add-pass sheet. */
const addPass = async () => {
  await userEvent.click(page.getByRole("button", { name: "Add", exact: true }));
  await userEvent.click(await found(() => menuItem("Med time")));
};
const action = async (name: string, item: string) => {
  await userEvent.click(
    await found(() => row(name)?.querySelector(`button[aria-label="Actions for ${name}"]`)),
  );
  await userEvent.click(await found(() => menuItem(item)));
};
/** The Undo in a delete's toast. */
const undoIn = (name: string) =>
  page.getByRole("alertdialog", { name: `Deleted: ${name}` }).getByRole("button", { name: "Undo" });
const stored = async (device: { query: <T>(sql: string, p?: unknown[]) => Promise<T[]> }, id: string) =>
  (
    await device.query<{ name: string; time: string; sort_order: number; deleted_at: string | null }>(
      "SELECT name, time, sort_order, deleted_at FROM medication_pass WHERE id = ?",
      [id],
    )
  )[0];

/** "Noon" at 12:00, as synced: adding one through the sheet is "adds a pass"'s. */
const NOON = medicationPass({ name: "Noon", time: "12:00", sortOrder: 2 });

describe("the tab", () => {
  test("lists the group's passes by time, then name, whatever their sort orders say, each with its medications, under its one line; the description says what med times are and, on a device elsewhere, whose time, by the recipient's place (B-2498); a retime from another device shows without a reload; the menu has no Move up or Move down; a saved 08:10 pass keeps its time through a rename", async () => {
    const late = medicationPass({ name: "Late", time: "22:00", sortOrder: 0 });
    const brunch = medicationPass({ name: "brunch", time: "08:00", sortOrder: 7 });
    const offGrid = medicationPass({ name: "Breakfast", time: "08:10", sortOrder: 5 });
    const device = await open({
      extra: [
        fx.recipient({ timeZone: "Asia/Tokyo" }),
        recipientHome({ city: "Ashford", state: "Kanto" }),
        late,
        brunch,
        offGrid,
      ],
    });
    await expect
      .poll(passList)
      .toEqual(["brunch 08:00", "Morning 08:00", "Breakfast 08:10", "Evening 20:00", "Late 22:00"]);
    expect(medsIn("Morning")).toEqual(["Lisinopril 10 mg", "Metformin 500 mg"]);
    expect(medsIn("Evening")).toEqual(["Metformin 500 mg"]);
    expect(description()).toBe("When groups of medications are given. Times are in Ashford, Kanto time.");

    await device.sync({ ...MORNING, row: { ...MORNING.row, time: "07:30" } });
    await expect
      .poll(passList)
      .toEqual(["Morning 07:30", "brunch 08:00", "Breakfast 08:10", "Evening 20:00", "Late 22:00"]);
    // A saved 08:10 pass keeps its time through a rename.
    await action("Breakfast", "Edit");
    await expect.poll(() => FORM()).toBeTruthy();
    expect(input("time").value).toBe("08:10");
    await fillForm({ name: "First thing" });
    await expect.poll(() => row("First thing")).toBeTruthy();
    expect((await stored(device, offGrid.row.id))?.time).toBe("08:10");
    await userEvent.click(
      await found(() => row("Morning")?.querySelector('button[aria-label="Actions for Morning"]')),
    );
    await found(() => menuItem("Edit"));
    const items = [...document.querySelectorAll<HTMLElement>("[role=menuitem]")].map((m) =>
      m.textContent?.trim(),
    );
    expect(items).toEqual(["Edit", "Delete"]);
  });
});

describe("a card's lines", () => {
  test("its medications run the width of the text, past the buttons", async () => {
    await open({ width: 390 });
    await expect.poll(() => medsIn("Evening")).toHaveLength(1);
    const edges = (hook: string) => {
      const box = row("Evening")?.querySelector(hook)?.getBoundingClientRect();
      return { left: box?.left ?? 0, right: box?.right ?? 0 };
    };
    const meds = edges("[data-pass-medications]");
    const buttons = edges("[data-card-actions]");
    expect(buttons.right).toBeGreaterThan(buttons.left);
    expect(meds.right).toBeCloseTo(buttons.right, 0);
    expect(meds.left).toBeCloseTo(edges("[data-pass-name]").left, 0);
  });
});

describe("the comma between a pass's medications", () => {
  const list = (pass: string) => row(pass)!.querySelector<HTMLElement>("[data-pass-medications]")!;
  const inPass = (name: string, passId = EVENING.id) =>
    fx.medication({ name, strength: "5 mg", schedule: { type: "scheduled", slots: [{ passId }] } });

  test("stays on the line of a wrapped name's last word, outside the link's name and underline (B-2865)", async () => {
    const long = inPass("Acetaminophen with dextromethorphan and doxylamine nighttime liquid");
    await open({ extra: [long, inPass("Zinc")] });
    await expect.poll(() => medsIn("Evening")).toHaveLength(3);
    const link = list("Evening").querySelector<HTMLElement>(`[data-pass-medication="${long.row.id}"]`)!;

    // Every line an item takes holds its own link: none starts with, or is only, its comma.
    for (const item of list("Evening").children) {
      const own = item.querySelector("a")!.getBoundingClientRect();
      for (const line of item.getClientRects())
        expect(line.top < own.bottom - 1 && line.bottom > own.top + 1).toBe(true);
    }

    const comma = link.querySelector<HTMLElement>("[data-comma]")!;
    const name = comma.previousElementSibling!;
    const nameLines = [...name.getClientRects()];
    expect(nameLines.length).toBeGreaterThan(1);
    const lastLine = nameLines.at(-1)!;
    expect(comma.getClientRects()).toHaveLength(1);
    const mark = comma.getBoundingClientRect();
    expect(mark.width).toBeGreaterThan(0);
    expect(mark.top).toBeCloseTo(lastLine.top, 0);
    expect(mark.left).toBeCloseTo(lastLine.right, 0);

    await expect
      .element(page.getByRole("link", { name: link.textContent, exact: true }))
      .toHaveAttribute("data-pass-medication", long.row.id);
    await userEvent.hover(link);
    await expect.poll(() => getComputedStyle(name).textDecorationLine).toBe("underline");
    for (let el: HTMLElement | null = comma; el && el !== link.parentElement; el = el.parentElement)
      expect(getComputedStyle(el).textDecorationLine).toBe("none");
    await userEvent.unhover(link);
  });

  test("in a narrow row a wrap never parts the number from its unit, and the comma still follows the name", async () => {
    const ibuprofen = fx.medication({
      name: "Ibuprofen",
      strength: "600 mg",
      schedule: { type: "scheduled", slots: [{ passId: NOON.row.id }] },
    });
    await open({ extra: [NOON, ibuprofen, inPass("Zinc", NOON.row.id)] });
    await expect.poll(() => medsIn("Noon")).toEqual(["Ibuprofen 600 mg", "Zinc 5 mg"]);
    const narrow = list("Noon");
    const link = narrow.querySelector<HTMLElement>(`[data-pass-medication="${ibuprofen.row.id}"]`)!;
    const comma = link.querySelector<HTMLElement>("[data-comma]")!;
    const name = comma.previousElementSibling!;
    const text = document.createTreeWalker(name, NodeFilter.SHOW_TEXT).nextNode()!;
    const part = (word: string) => {
      const range = document.createRange();
      const start = text.textContent!.indexOf(word);
      range.setStart(text, start);
      range.setEnd(text, start + word.length);
      return range.getBoundingClientRect();
    };
    // Every width, so one of them breaks between the number and its unit if anything can.
    let wrapped = 0;
    for (let width = 110; width <= 220; width += 2) {
      narrow.style.width = `${width}px`;
      expect(part("mg").top, `at ${width}px`).toBeCloseTo(part("600").top, 0);
      const mark = comma.getBoundingClientRect();
      expect(mark.top, `at ${width}px`).toBeCloseTo(part("mg").top, 0);
      expect(mark.left, `at ${width}px`).toBeCloseTo(part("mg").right, 0);
      if (part("600").top > part("Ibuprofen").top + 1) wrapped++;
    }
    expect(wrapped).toBeGreaterThan(0);
  });

  test("two short names share a line with a comma and a space between them, and the last has none", async () => {
    await open({ role: "viewer", extra: [NOON, inPass("Iron", NOON.row.id), inPass("Zinc", NOON.row.id)] });
    await expect.poll(() => medsIn("Noon")).toEqual(["Iron 5 mg", "Zinc 5 mg"]);
    const links = [...list("Noon").querySelectorAll("a")];
    const first = links[0]!;
    const last = links[1]!;
    expect(last.getBoundingClientRect().top).toBeCloseTo(first.getBoundingClientRect().top, 0);
    const comma = first.querySelector("[data-comma]")!;
    expect(getComputedStyle(comma, "::after").content).toBe('","');
    expect(last.getBoundingClientRect().left).toBeGreaterThan(comma.getBoundingClientRect().right + 1);
    expect(last.querySelector("[data-comma]")).toBeNull();
  });
});

describe("the add-pass sheet's URL", () => {
  test.each([
    [
      "a viewer",
      { role: "viewer" as const },
      // Who reads the passes and their medications there, told so, with no controls.
      () => {
        expect(passList()).toEqual(["Morning 08:00", "Evening 20:00"]);
        expect(medsIn("Morning")).toEqual(["Lisinopril 10 mg", "Metformin 500 mg"]);
        expect(document.querySelector<HTMLElement>("main header [data-add-medication]")).toBeNull();
        expect([...document.querySelectorAll<HTMLElement>("main [data-passes] button")]).toHaveLength(0);
        expect(description()).toContain("You can view the med times");
      },
    ],
    ["a writer in a group with 8 passes", { extra: SIX_MORE }, () => {}],
  ])("sends %s to the Passes tab, with no sheet", async (_, options, then) => {
    const device = await open({ ...options, url: NEW_PASS });
    await expect.poll(() => device.location()).toBe(PASSES);
    await expect.poll(() => rows().length).toBeGreaterThan(0);
    expect(document.querySelector<HTMLElement>("[role=dialog]")).toBeNull();
    then();
  });
});

describe("a writer", () => {
  test("adds a pass, in its place by time, and the sheet closes back to the tab; a taken name (any case) is refused on its field", async () => {
    const device = await open();
    await addPass();
    await expect.poll(() => device.location()).toBe(NEW_PASS);
    await fillForm({ name: "morning", time: "07:00" });
    await expect.poll(() => input("name").getAttribute("aria-invalid")).toBe("true");
    const describedBy = input("name").getAttribute("aria-describedby")!.split(" ").pop()!;
    await expect
      .poll(() => document.getElementById(describedBy)?.textContent)
      .toBe("Another med time already has that name");
    await fillForm({ name: "Noon", time: "12:00" });
    await expect.poll(passList).toEqual(["Morning 08:00", "Noon 12:00", "Evening 20:00"]);
    await expect.poll(() => !FORM() && device.location()).toBe(PASSES);
    await expect
      .poll(() => row("Noon")?.querySelector("[data-pass-medications-none]")?.textContent)
      .toBe("No medications yet");
    const [noon] = await device.query<{ time: string; deleted_at: string | null }>(
      "SELECT time, deleted_at FROM medication_pass WHERE name = 'Noon'",
    );
    expect(noon).toMatchObject({ time: "12:00", deleted_at: null });
    expect((await device.queued()).some((w) => w.type === "medication_pass")).toBe(true);
  });

  test("a retime moves its medications with it and writes one passMoved entry naming them; the list stays by time; a rename saves", async () => {
    const noon = NOON.id;
    const PASS_MED = fx.medication({
      name: "Pass med",
      strength: "5 mg",
      schedule: { type: "scheduled", slots: [{ passId: noon, amount: "2 tablets" }] },
    });
    const device = await open({ extra: [NOON, PASS_MED] });
    await expect.poll(() => medsIn("Noon")).toEqual(["Pass med 5 mg"]);

    await action("Noon", "Edit");
    await fillForm({ time: "12:30" });
    await expect
      .poll(() => row("Noon")?.querySelector<HTMLTimeElement>("[data-pass-time]")?.dateTime)
      .toBe("12:30");
    const moved = await device.query<{ details: string }>(
      "SELECT details FROM timeline_entry WHERE kind = 'medicationChange' AND json_extract(details, '$.passId') = ?",
      [noon],
    );
    expect(moved).toHaveLength(1);
    expect(JSON.parse(moved[0]?.details ?? "null")).toMatchObject({
      change: "passMoved",
      beforeTime: "12:00",
      afterTime: "12:30",
      medicationIds: [PASS_MED.id],
    });
    expect(medsIn("Noon")).toEqual(["Pass med 5 mg"]);

    expect(passList()).toEqual(["Morning 08:00", "Noon 12:30", "Evening 20:00"]);

    await action("Noon", "Edit");
    await fillForm({ name: "Lunch" });
    await expect.poll(() => row("Lunch")).toBeTruthy();
    expect((await stored(device, noon))?.name).toBe("Lunch");
  });

  describe("Delete", () => {
    /** Noon added, with a medication in it at 2 tablets. */
    const openNoon = async () => {
      const noon = NOON.id;
      const PASS_MED = fx.medication({
        name: "Pass med",
        schedule: { type: "scheduled", slots: [{ passId: noon, amount: "2 tablets" }] },
      });
      const device = await open({ extra: [NOON, PASS_MED] });
      await expect.poll(() => medsIn("Noon")).toEqual(["Pass med 10 mg"]);
      return { device, noon, PASS_MED };
    };
    const scheduleOf = async (device: Awaited<ReturnType<typeof open>>, id: string) =>
      JSON.parse(
        (await device.query<{ schedule: string }>("SELECT schedule FROM medication WHERE id = ?", [id]))[0]
          ?.schedule ?? "null",
      ) as unknown;
    const changesOf = (device: Awaited<ReturnType<typeof open>>, id: string) =>
      device.query(
        "SELECT id FROM timeline_entry WHERE kind = 'medicationChange' AND json_extract(details, '$.medicationId') = ?",
        [id],
      );

    test("removes the Med time at once with Deleted: and Undo; its medications keep the time, with their amount and no change entry; Undo brings it back with its medications on it; the upload carries the kept schedules and the write-backs are flagged", async () => {
      const { device, noon, PASS_MED } = await openNoon();
      const before = await scheduleOf(device, PASS_MED.id);
      const queuedBefore = (await device.queued()).length;
      await action("Noon", "Delete");
      await expect.poll(() => row("Noon")).toBeUndefined();
      expect(OPEN_DIALOG()).toBeFalsy();
      await expect.element(undoIn("Noon")).toBeVisible();
      // Scrubbed here as the server scrubs it.
      expect(await stored(device, noon)).toMatchObject({ name: "" });
      expect((await stored(device, noon))?.deleted_at).not.toBeNull();
      expect(await scheduleOf(device, PASS_MED.id)).toEqual({
        type: "scheduled",
        slots: [{ time: "12:00", amount: "2 tablets" }],
      });
      expect(await changesOf(device, PASS_MED.id)).toHaveLength(0);

      await userEvent.click(undoIn("Noon"));
      await expect.poll(() => medsIn("Noon")).toEqual(["Pass med 10 mg"]);
      expect(await stored(device, noon)).toMatchObject({ name: "Noon", deleted_at: null });
      expect(await scheduleOf(device, PASS_MED.id)).toEqual(before);
      expect(await changesOf(device, PASS_MED.id)).toHaveLength(0);

      const writes = (await device.queued()).slice(queuedBefore);
      expect(writes.map((w) => [w.op, w.type, w.id])).toEqual([
        ["PATCH", "medication_pass", noon],
        ["PATCH", "medication", PASS_MED.id],
        ["PATCH", "medication_pass", noon],
        ["PATCH", "medication", PASS_MED.id],
      ]);
      const [, , restore, back] = writes;
      expect(restore?.data).toMatchObject({ deleted_at: null, name: "Noon" });
      expect(JSON.parse(restore?.metadata ?? "null")).toEqual({
        schedules: [{ medicationId: PASS_MED.id, schedule: before }],
      });
      expect(back?.metadata).toBe(PASS_REWRITE_METADATA);
      expect(JSON.parse(String(back?.data?.schedule))).toEqual(before);
    });

    test("Undo puts a medication back when the synced rewrite's keys come in another order, and leaves one edited after the delete with its edit, though the kept schedule still goes up", async () => {
      const { device, noon, PASS_MED } = await openNoon();
      const OTHER = fx.medication({
        name: "Other med",
        strength: "5 mg",
        schedule: { type: "scheduled", slots: [{ passId: noon, amount: "1 tablet" }] },
      });
      await device.sync(OTHER);
      await device.settle();
      await expect.poll(() => medsIn("Noon")).toEqual(["Other med 5 mg", "Pass med 10 mg"]);
      const before = await scheduleOf(device, PASS_MED.id);
      const otherBefore = await scheduleOf(device, OTHER.id);
      await action("Noon", "Delete");
      await expect.poll(() => row("Noon")).toBeUndefined();
      // The server's rewrite, as its jsonb orders it.
      const synced = '{"slots": [{"amount": "2 tablets", "time": "12:00"}], "type": "scheduled"}';
      const [local] = await device.query<{ schedule: string }>(
        "SELECT schedule FROM medication WHERE id = ?",
        [PASS_MED.id],
      );
      expect(local?.schedule).not.toBe(synced);
      await device.sync({ ...PASS_MED, row: { ...PASS_MED.row, schedule: synced } });
      const edited = { type: "scheduled", slots: [{ time: "13:00", amount: "1 tablet" }] };
      await device.sync({ ...OTHER, row: { ...OTHER.row, schedule: JSON.stringify(edited) } });
      await device.settle();
      const queuedBefore = (await device.queued()).length;
      await userEvent.click(undoIn("Noon"));
      await expect.poll(() => medsIn("Noon")).toEqual(["Pass med 10 mg"]);
      expect(await scheduleOf(device, PASS_MED.id)).toEqual(before);
      expect(await scheduleOf(device, OTHER.id)).toEqual(edited);
      const writes = (await device.queued()).slice(queuedBefore);
      expect(writes.map((w) => [w.op, w.type, w.id])[0]).toEqual(["PATCH", "medication_pass", noon]);
      // The edited one itself is never written.
      expect(writes.filter((w) => w.id === OTHER.id)).toEqual([]);
      // The server decides again with what it holds: the edited one's kept schedule goes up too.
      const kept = (JSON.parse(writes[0]?.metadata ?? "null") as { schedules: unknown[] }).schedules;
      expect(kept).toContainEqual({ medicationId: OTHER.id, schedule: otherBefore });
    });
  });
});

// The form's choice of when, and what a save stored.
const radio = (name: string, value: string) =>
  FORM()?.querySelector<HTMLElement>(`input[name="${name}"][value="${value}"]`);
const choose = async (value: PassTimingChoice) =>
  userEvent.click(await found(() => radio(PASS_FIELD.timing, value)));
const submit = async () => userEvent.click(await found(() => FORM()?.querySelector('button[type="submit"]')));
const passRows = (device: Awaited<ReturnType<typeof open>>, name: string) =>
  device.query<{ id: string; time: string; timing: string | null }>(
    "SELECT id, time, timing FROM medication_pass WHERE name = ?",
    [name],
  );
const entries = (device: Awaited<ReturnType<typeof open>>) =>
  device.query<{ id: string; details: string }>(
    "SELECT id, details FROM timeline_entry WHERE kind = 'medicationChange'",
  );

const kit = { type: "asNeeded" as const, maxPerDay: 4, minMinutes: 240 };

describe("every few hours", () => {
  const startsAt = zonedInstant("2027-06-09", "14:00", TEST_TIME_ZONE).toISOString();
  const every4 = { type: "interval" as const, everyMinutes: 240, from: "given" as const, startsAt };

  test('adds one every 4 hours from when given, its first dose at 14:00, and the tab reads so; with the hours left empty, the field says so and takes focus, and nothing is added; a writer then makes "Comfort kit" as needed, up to 4 a day, 4 hours apart, and its row reads so', async () => {
    const device = await open({ url: NEW_PASS });
    await choose("interval");
    await userEvent.fill(input("name"), "Comfort");
    await submit();
    await expect.poll(() => input(FIELD.everyHours).getAttribute("aria-invalid")).toBe("true");
    const describedBy = input(FIELD.everyHours).getAttribute("aria-describedby")?.split(" ").pop() ?? "";
    expect(document.getElementById(describedBy)?.textContent).toBeTruthy();
    await expect.poll(() => document.activeElement).toBe(input(FIELD.everyHours));
    expect(FORM()?.querySelector("[role=alert]")).toBeNull();
    expect(await passRows(device, "Comfort")).toEqual([]);

    await userEvent.fill(input(FIELD.everyHours), "4");
    await userEvent.click(await found(() => radio(FIELD.intervalFrom, "given")));
    await typeNextDose("2027-06-09T14:00");
    await submit();
    await expect
      .poll(() => row("Comfort")?.querySelector("[data-pass-timing]")?.textContent)
      .toBe(passTimingText(every4));
    await expect.poll(() => !FORM() && device.location()).toBe(PASSES);
    const [comfort] = await passRows(device, "Comfort");
    expect(comfort?.time).toBe("14:00");
    expect(JSON.parse(comfort?.timing ?? "null")).toEqual(every4);

    await addPass();
    await choose("asNeeded");
    expect(input("time").closest("[hidden]")).toBeTruthy();
    expect(input(FIELD.everyHours).closest("[hidden]")).toBeTruthy();
    await userEvent.fill(input("name"), "Comfort kit");
    await userEvent.fill(input(FIELD.maxPerDay), "4");
    await userEvent.fill(input(FIELD.minHours), "4");
    await submit();
    await expect
      .poll(() => row("Comfort kit")?.querySelector("[data-pass-timing]")?.textContent)
      .toBe(passTimingText(kit));
    await expect.poll(() => !FORM() && device.location()).toBe(PASSES);
    const [kitRow] = await passRows(device, "Comfort kit");
    expect(JSON.parse(kitRow?.timing ?? "null")).toEqual(kit);
    expect(kitRow?.time).toMatch(/^\d\d:00$/);
  });

  test("opened directly by a writer, it shows over the tab, marks its name and time (B-801), starts at the current hour in the recipient's zone, not the device's, and Cancel replaces it with the tab; switching keeps what was typed in each, and At a time adds at the time alone", async () => {
    const device = await open({ url: NEW_PASS, extra: [fx.recipient({ timeZone: "Asia/Tokyo" })] });
    await expect.poll(FORM).toBeTruthy();
    expect(passList()).toEqual(["Morning 08:00", "Evening 20:00"]);
    // Every few hours' own fields stay hidden until it's chosen; the name isn't natively required.
    const hidden = requiredLabels(FORM()?.querySelector("[hidden]"));
    expect(hidden).toHaveLength(3);
    expect(requiredLabels(FORM())).toEqual(["Name", "When", "Time", ...hidden]);
    expect(input("name").getAttribute("aria-required")).toBe("true");
    expect(input("name").required).toBe(false);
    expect(input("time").value).toBe(currentHourTime("Asia/Tokyo"));
    const cancel = [...FORM()!.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Cancel");
    await userEvent.click(await found(() => cancel));
    await expect.poll(() => !FORM() && device.location()).toBe(PASSES);

    await addPass();
    await expect.poll(FORM).toBeTruthy();
    const visible = (name: string) => !input(name).closest("[hidden]");
    await userEvent.fill(input("name"), "Noon");
    await pickTime(() => input("time"), "12:15");
    expect(visible(FIELD.everyHours)).toBe(false);
    await choose("interval");
    await userEvent.fill(input(FIELD.everyHours), "6");
    expect(visible("time")).toBe(false);
    await choose("clock");
    expect(visible("time")).toBe(true);
    expect(visible(FIELD.everyHours)).toBe(false);
    await choose("interval");
    expect(input(FIELD.everyHours).value).toBe("6");
    await choose("clock");
    expect(input("time").value).toBe("12:15");
    await submit();
    await expect.poll(passList).toEqual(["Morning 08:00", "Noon 12:15", "Evening 20:00"]);
    expect(await passRows(device, "Noon")).toMatchObject([{ time: "12:15", timing: null }]);
  });

  test("a refusal about no field, then one about the timing as a whole, is the form's message, and takes focus", async () => {
    const refusals = [
      { result: refuse("Not now"), message: "Not now" },
      {
        result: refuse("The med time is invalid", [{ path: "timing", message: "Not that timing" }]),
        message: "Not that timing",
      },
    ];
    let sent = 0;
    await renderWithDevice({
      route: {
        path: "/app/groups/:groupId/medications/passes/new",
        module: newPassSheet,
        actionResult: () => refusals[sent++]?.result,
      },
      url: NEW_PASS,
    });
    await choose("interval");
    for (const { message } of refusals) {
      input("name").focus();
      await submit();
      await expect.poll(() => FORM()?.querySelector("[role=alert]")?.textContent).toBe(message);
      const alert = await found(() => FORM()?.querySelector("[role=alert]"));
      await expect.poll(() => document.activeElement).toBe(alert.parentElement);
      expect(FORM()?.querySelector('[aria-invalid="true"]')).toBeNull();
    }
  });
});

describe("as needed", () => {
  test("a medication in an as-needed Med time gets the list's as-needed Log", async () => {
    const KIT = medicationPass({
      name: "Comfort kit",
      time: "09:00",
      timing: JSON.stringify(kit),
      sortOrder: 2,
    });
    const IN_KIT = fx.medication({
      name: "Lorazepam",
      dose: "1 tablet",
      schedule: { type: "scheduled", slots: [{ passId: KIT.id }] },
    });
    await open({ url: LIST, extra: [KIT, IN_KIT] });
    const listRow = (id: string) =>
      document.querySelector<HTMLElement>(`main li[data-medication-id="${id}"]`);
    await found(() => listRow(IN_KIT.id)?.querySelector("[data-log-as-needed]"));
    expect(listRow(IN_KIT.id)?.querySelector("[data-log-dose]")).toBeNull();
    expect(listRow(LISINOPRIL.id)?.querySelector("[data-log-dose]")).toBeTruthy();
  });
});

describe("today on the tab, on a fixed clock", () => {
  const SAM = fx.person({ name: "Sam Okafor", role: "caretaker" });
  /** Rounds, 7 minutes back, with two medications; Late, 4 minutes back, already given by Sam. */
  const ROUNDS = medicationPass({ name: "Rounds", time: clockAt(-7), sortOrder: 0 });
  const LATE = medicationPass({ name: "Late", time: clockAt(-4), sortOrder: 1 });
  const inPass = (name: string, passId: string) =>
    fx.medication({
      name,
      strength: "5 mg",
      dose: "1 tablet",
      schedule: { type: "scheduled", slots: [{ passId }] },
    });
  const XA = inPass("Xa", ROUNDS.id);
  const YB = inPass("Yb", ROUNDS.id);
  const ZC = inPass("Zc", LATE.id);
  const ZC_GIVEN = fx.dose({
    medicationId: ZC.id,
    createdBy: SAM.id,
    occurredAt: clockMoment(-2),
    details: JSON.stringify({
      medicationId: ZC.id,
      status: "given",
      amount: "1 tablet",
      scheduledFor: LATE.row.time,
      passId: LATE.id,
    }),
  });
  /** Zc given again, 1 minute back: a double dose in Late. */
  const ZC_AGAIN = fx.dose({
    medicationId: ZC.id,
    occurredAt: clockMoment(-1),
    details: JSON.stringify({
      medicationId: ZC.id,
      status: "given",
      amount: "1 tablet",
      scheduledFor: LATE.row.time,
      passId: LATE.id,
    }),
  });
  const world = [SAM, fx.recipient({ timeZone: TEST_TIME_ZONE }), ROUNDS, LATE, XA, YB, ZC, ZC_GIVEN];
  const openToday = (role: "caretaker" | "viewer" = "caretaker", extra: unknown[] = []) =>
    renderWithDevice({
      route: MEDICATION_ROUTES,
      url: PASSES,
      role,
      fixtures: [...world, ...(extra as [])],
    });
  const warnings = (passId: string) =>
    [...(state(passId)?.querySelectorAll<HTMLElement>("[data-extra-dose-text]") ?? [])].map(plain);
  const state = (passId: string) => document.querySelector<HTMLElement>(`main [data-pass="${passId}"]`);
  const givenAll = (passId: string) => state(passId)?.querySelector<HTMLElement>("[data-given-all]") ?? null;
  const badge = (passId: string) => state(passId)?.querySelector("[data-pass-badge]")?.textContent ?? null;
  const UNDO = () =>
    document.querySelector<HTMLElement>("[data-pass-undo-label]")?.textContent?.trim() ?? null;
  const doses = (device: { query: <T>(sql: string) => Promise<T[]> }) => device.query<DoseRow>(DOSES_SQL);

  beforeEach(() => {
    fixClock(CLOCK);
  });
  afterEach(() => {
    clearUndo();
    vi.useRealTimers();
  });

  test("a done pass shows its state and who logged it, with no Given all, and a single dose no double-dose warning; a writer's Given all logs every open medication in that pass and offers Undo here; Undo removes them", async () => {
    const device = await openToday();
    await expect.poll(() => badge(LATE.id)).toBe("Done");
    expect(state(LATE.id)?.dataset.passState).toBe("done");
    expect(state(LATE.id)?.querySelector("[data-pass-logged]")?.textContent).toBe("Sam Okafor logged 1 of 1");
    expect(givenAll(LATE.id)).toBeNull();
    expect(document.querySelector("main [data-extra-dose]")).toBeNull();
    await expect.poll(() => badge(ROUNDS.id)).toBe("Due");
    expect(givenAll(ROUNDS.id)?.getAttribute("aria-label")).toContain("Given all: Rounds, ");
    await userEvent.click(await found(() => givenAll(ROUNDS.id)));
    await expect.poll(() => state(ROUNDS.id)?.dataset.passState).toBe("done");
    await expect.poll(UNDO).toBe("Rounds logged");
    expect(givenAll(ROUNDS.id)).toBeNull();
    expect(state(ROUNDS.id)?.querySelector("[data-pass-logged]")?.textContent).toBe("you logged 2 of 2");
    const logged = (await doses(device)).filter((d) => d.passId === ROUNDS.id);
    expect(logged.map((d) => d.medicationId).sort()).toEqual([XA.id, YB.id].sort());
    expect(logged.every((d) => d.status === "given")).toBe(true);
    expect(new Set(logged.map((d) => d.passLogId)).size).toBe(1);
    // The card itself opens nothing; the menu stays.
    expect(state(ROUNDS.id)?.querySelector('button[aria-label="Actions for Rounds"]')).toBeTruthy();

    await userEvent.click(await found(() => document.querySelector("[data-pass-undo-button]")));
    await expect.poll(() => state(ROUNDS.id)?.dataset.passState).toBe("due");
    await expect.poll(UNDO).toBeNull();
    expect((await doses(device)).filter((d) => d.passId === ROUNDS.id)).toHaveLength(0);
    expect(givenAll(ROUNDS.id)).toBeTruthy();
  });

  test("a medication given twice in a pass today shows the double-dose badge and both times on its card, to a viewer too", async () => {
    await openToday("viewer", [ZC_AGAIN]);
    await expect
      .poll(() => warnings(LATE.id))
      .toEqual([
        `Zc 5 mg: Given twice: ${clockText(clockAt(-2), activeWords())} and ${clockText(clockAt(-1), activeWords())}`,
      ]);
    expect(state(LATE.id)?.querySelector("[data-extra-dose-badge]")?.textContent).toBe("Double dose");
    expect(state(ROUNDS.id)?.querySelector("[data-extra-dose]")).toBeNull();
    // A viewer sees each pass's state with no Given all and no Undo.
    expect(badge(ROUNDS.id)).toBe("Due");
    expect(badge(LATE.id)).toBe("Done");
    expect(document.querySelector("main [data-given-all]")).toBeNull();
    expect(document.querySelector("[data-pass-undo]")).toBeNull();
    expect([...document.querySelectorAll<HTMLElement>("main [data-passes] button")]).toHaveLength(0);
  });

  describe("an interval med time", () => {
    const COMFORT_ID = "0b6f3c52-5a1c-4d0e-9a37-6f1d2c8e4b15";
    /** Every 4 hours, its first dose at 05:55 on the clock's day. */
    const every4 = (from: "due" | "given") => ({
      type: "interval" as const,
      everyMinutes: 240,
      from,
      startsAt: clockMoment(-245),
    });
    const comfort = (from: "due" | "given") =>
      medicationPass({
        id: COMFORT_ID,
        name: "Comfort",
        time: clockAt(-245),
        timing: JSON.stringify(every4(from)),
        sortOrder: 2,
      });
    const PA = inPass("Pa", COMFORT_ID);
    const QB = inPass("Qb", COMFORT_ID);
    const answered = (time: string, occurredAt: string) =>
      [PA, QB].map((m) =>
        fx.dose({
          medicationId: m.id,
          occurredAt,
          details: JSON.stringify({
            medicationId: m.id,
            status: "given",
            amount: "1 tablet",
            scheduledFor: time,
            passId: COMFORT_ID,
          }),
        }),
      );
    /** The 05:55 round, given on time. */
    const FIRST = answered(clockAt(-245), clockMoment(-245));
    const shownTiming = (passId: string) =>
      state(passId)?.querySelector("[data-pass-timing]")?.textContent ?? null;

    test.each(["given", "due"] as const)(
      "its row reads its timing, with its due round's badge and Given all for that round (from %s)",
      async (from) => {
        const device = await openToday("caretaker", [comfort(from), PA, QB, ...FIRST]);
        // The 09:55 round: the 05:55 one is done, and from due 13:55 is still ahead.
        await expect.poll(() => badge(COMFORT_ID)).toBe("Due");
        expect(shownTiming(COMFORT_ID)).toBe(passTimingText(every4(from)));
        expect(state(COMFORT_ID)?.querySelector("[data-pass-time]")).toBeNull();
        expect(givenAll(COMFORT_ID)?.getAttribute("aria-label")).toContain(
          clockText(clockAt(-5), activeWords()),
        );
        await userEvent.click(await found(() => givenAll(COMFORT_ID)));
        const logged = async () =>
          (await doses(device))
            .filter((d) => d.passId === COMFORT_ID && d.occurredAt >= clockMoment(-1))
            .map((d) => `${d.medicationId} ${d.scheduledFor} ${d.status}`)
            .sort();
        await expect.poll(logged).toEqual([PA, QB].map((m) => `${m.id} ${clockAt(-5)} given`).sort());
      },
    );

    test("after today's last round is given it's done, with no Given all, though the next is at 01:00", async () => {
      const tonight = (time: string) => zonedInstant("2027-06-09", time, TEST_TIME_ZONE);
      fixClock(tonight("21:05"));
      const pass = comfort("given");
      const timing = JSON.stringify({ ...every4("given"), startsAt: tonight("21:00").toISOString() });
      await openToday("caretaker", [
        { ...pass, row: { ...pass.row, time: "21:00", timing } },
        PA,
        QB,
        ...answered("21:00", tonight("21:00").toISOString()),
      ]);
      await expect.poll(() => state(COMFORT_ID)?.dataset.passState).toBe("done");
      expect(state(COMFORT_ID)?.querySelector("[data-pass-logged]")?.textContent).toContain("2 of 2");
      expect(givenAll(COMFORT_ID)).toBeNull();
    });

    test("a clock row beside it still shows its time; Delete keeps its medications on that timing at once, and Undo puts them back on it", async () => {
      const device = await openToday("caretaker", [comfort("given"), PA, QB]);
      await expect.poll(() => shownTiming(COMFORT_ID)).toBe(passTimingText(every4("given")));
      expect(shownTiming(ROUNDS.id)).toBeNull();
      const time = state(ROUNDS.id)?.querySelector<HTMLTimeElement>("[data-pass-time]");
      expect(time?.dateTime).toBe(clockAt(-7));
      expect(time?.textContent).toBe(clockText(clockAt(-7), activeWords()));
      await expect.poll(() => row("Comfort")).toBeTruthy();
      await action("Comfort", "Delete");
      await expect.poll(() => row("Comfort")).toBeUndefined();
      expect(OPEN_DIALOG()).toBeFalsy();
      const scheduleOf = async (id: string) =>
        JSON.parse(
          (await device.query<{ schedule: string }>("SELECT schedule FROM medication WHERE id = ?", [id]))[0]
            ?.schedule ?? "null",
        ) as unknown;
      expect(await scheduleOf(PA.id)).toMatchObject({ type: "interval", everyMinutes: 240, from: "given" });
      await userEvent.click(undoIn("Comfort"));
      await expect.poll(() => row("Comfort")).toBeTruthy();
      for (const m of [PA, QB])
        expect(await scheduleOf(m.id)).toEqual({ type: "scheduled", slots: [{ passId: COMFORT_ID }] });
    });
  });
});

describe("editing when a pass is given", () => {
  const COMFORT_ID = "3c9a7d14-8e52-4f06-b1d8-52e0a7c96f31";
  const timed = (id: string, name: string) =>
    fx.medication({ name, dose: "1 tablet", schedule: { type: "scheduled", slots: [{ passId: id }] } });
  /** Every 4 hours from when given, its first dose at 04:00 on the clock's day. */
  const every4 = {
    type: "interval" as const,
    everyMinutes: 240,
    from: "given" as const,
    startsAt: clockMoment(-360),
  };
  const COMFORT = medicationPass({
    id: COMFORT_ID,
    name: "Comfort",
    time: clockAt(-360),
    timing: JSON.stringify(every4),
    sortOrder: 2,
  });
  const PA = timed(COMFORT_ID, "Pa");
  const QB = timed(COMFORT_ID, "Qb");
  const given = (medication: { id: string }, scheduled: number, minutes: number) =>
    fx.dose({
      medicationId: medication.id,
      occurredAt: clockMoment(minutes),
      details: JSON.stringify({
        medicationId: medication.id,
        status: "given",
        amount: "1 tablet",
        scheduledFor: clockAt(scheduled),
        passId: COMFORT_ID,
      }),
    });
  /** The 04:00 round given from 04:05, and the 08:05 one from 08:10: the next is at 12:10. */
  const FIRST = [given(PA, -360, -355), given(QB, -360, -340)];
  const SECOND = [given(QB, -115, -90), given(PA, -115, -110)];
  const ZONE = fx.recipient({ timeZone: TEST_TIME_ZONE });
  const openWith = (...extra: unknown[]) => open({ extra: [ZONE, ...extra] });
  const openComfort = () => openWith(COMFORT, PA, QB, ...FIRST, ...SECOND);
  const edit = async (name: string) => {
    await action(name, "Edit");
    await expect.poll(FORM).toBeTruthy();
  };
  const chosen = () =>
    FORM()?.querySelector<HTMLInputElement>(`input[name="${PASS_FIELD.timing}"]:checked`)?.value;
  const shownAt = (minutes: number) => {
    const at = new Date(clockMoment(minutes));
    return `${dayInZone(at, TEST_TIME_ZONE)}T${timeInZone(at, TEST_TIME_ZONE)}`;
  };
  const storedTiming = async (device: Awaited<ReturnType<typeof open>>, name: string) => {
    const [pass] = await passRows(device, name);
    return { time: pass?.time, timing: JSON.parse(pass?.timing ?? "null") as unknown };
  };

  beforeEach(() => {
    fixClock(CLOCK);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test("an interval one shows Every few hours, its hours and its next dose; the hours and Counted from changed and changed back close without asking; saved untouched, it writes nothing; 4 hours to 3 from given starts 3 hours after the latest round's earliest dose, and writes one entry; hours left changed ask (B-3010)", async () => {
    const device = await openComfort();
    await edit("Comfort");
    expect(chosen()).toBe("interval");
    expect(input("time").closest("[hidden]")).toBeTruthy();
    expect(input(FIELD.everyHours).closest("[hidden]")).toBeNull();
    expect(input(FIELD.everyHours).value).toBe("4");
    expect(nextDose()).toBe(shownAt(130));
    expect(FORM()?.querySelector("[data-pass-changes]")?.textContent).toContain("Comfort");
    // The hours and Counted from changed and changed back close without asking (B-3010).
    const start = nextDose();
    await userEvent.fill(input(FIELD.everyHours), "3");
    await expect.poll(nextDose).not.toBe(start);
    await userEvent.fill(input(FIELD.everyHours), "4");
    await expect.poll(nextDose).toBe(start);
    await userEvent.click(await found(() => radio(FIELD.intervalFrom, "due")));
    await expect.poll(nextDose).not.toBe(start);
    await userEvent.click(await found(() => radio(FIELD.intervalFrom, "given")));
    await expect.poll(nextDose).toBe(start);
    await userEvent.keyboard("{Escape}");
    await expect.poll(FORM).toBeNull();
    await edit("Comfort");
    await submit();
    await expect.poll(FORM).toBeNull();
    expect(await storedTiming(device, "Comfort")).toEqual({ time: clockAt(-360), timing: every4 });
    expect(await entries(device)).toEqual([]);
    expect(await device.queued()).toEqual([]);

    await edit("Comfort");
    await userEvent.fill(input(FIELD.everyHours), "3");
    await expect.poll(nextDose).toBe(shownAt(70));
    await submit();
    await expect.poll(FORM).toBeNull();
    const every3 = { ...every4, everyMinutes: 180, startsAt: clockMoment(70) };
    expect(await storedTiming(device, "Comfort")).toEqual({
      time: clockAt(-360),
      timing: { ...every3, startsAt: new Date(every3.startsAt).toISOString() },
    });
    const moved = await entries(device);
    expect(moved).toHaveLength(1);
    expect(JSON.parse(moved[0]?.details ?? "null")).toMatchObject({
      change: "passMoved",
      passId: COMFORT_ID,
      beforeTiming: { everyMinutes: 240 },
      afterTiming: { everyMinutes: 180 },
      medicationIds: [PA.id, QB.id].sort(),
    });

    // Hours left changed ask (B-3010).
    await edit("Comfort");
    await userEvent.fill(input(FIELD.everyHours), "6");
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => OPEN_DIALOG()?.textContent).toContain("Discard changes?");
  });

  test("Next dose at follows the hours and the anchor until a segment is changed, then keeps it, focus staying in the segment; changing it alone asks before Escape discards", async () => {
    const NINE = medicationPass({ name: "Nine", time: clockAt(-60), sortOrder: 3 });
    const device = await openWith(NINE, timed(NINE.id, "Rb"));
    await edit("Nine");
    await choose("interval");
    await userEvent.fill(input(FIELD.everyHours), "4");
    await expect.poll(nextDose).toBe(shownAt(180));
    await userEvent.fill(input(FIELD.everyHours), "3");
    await expect.poll(nextDose).toBe(shownAt(120));
    // From given there's no answer to count from: now.
    await userEvent.click(await found(() => radio(FIELD.intervalFrom, "given")));
    await expect.poll(nextDose).toBe(shownAt(0));
    await userEvent.click(await found(() => radio(FIELD.intervalFrom, "due")));
    await expect.poll(nextDose).toBe(shownAt(120));

    await userEvent.click(await found(() => nextDosePart("minute")));
    await userEvent.keyboard("{ArrowUp}");
    await expect.poll(nextDose).toBe(shownAt(121));
    expect(document.activeElement).toBe(nextDosePart("minute"));
    await userEvent.fill(input(FIELD.everyHours), "5");
    await userEvent.click(await found(() => radio(FIELD.intervalFrom, "given")));
    expect(nextDose()).toBe(shownAt(121));
    await submit();
    await expect.poll(FORM).toBeNull();
    expect((await storedTiming(device, "Nine")).timing).toMatchObject({
      startsAt: new Date(clockMoment(121)).toISOString(),
    });

    await edit("Nine");
    await userEvent.click(await found(() => nextDosePart("minute")));
    await userEvent.keyboard("{ArrowUp}");
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => OPEN_DIALOG()?.textContent).toContain("Discard changes?");
  });

  const clearHour = async () => {
    await userEvent.click(await found(() => nextDosePart("hour")));
    await userEvent.keyboard("{Backspace}{Backspace}");
    await expect.poll(() => nextDosePart("hour")?.hasAttribute("data-placeholder")).toBe(true);
  };
  const unfinished = () => page.getByText(textOf(common)("kit.dateTimeUnfinished"));

  test("with Next dose at's hour cleared, an edit is refused: the field says so and takes focus on it, and the sheet stays; the hour typed again saves the new time; back to At a time asks for a time: none is refused on its field, and one saves", async () => {
    const device = await openComfort();
    await edit("Comfort");
    await clearHour();
    await submit();
    await expect.element(unfinished()).toBeVisible();
    await expect.poll(() => document.activeElement).toBe(nextDosePart("hour"));
    expect(await storedTiming(device, "Comfort")).toEqual({ time: clockAt(-360), timing: every4 });
    await userEvent.keyboard("02");
    await expect.poll(nextDose).toBe(shownAt(250));
    await submit();
    await expect.poll(FORM).toBeNull();
    const typed = { ...every4, startsAt: new Date(clockMoment(250)).toISOString() };
    expect((await storedTiming(device, "Comfort")).timing).toEqual(typed);

    // Back to At a time asks for a time: none is refused on its field, and one saves.
    const saved = await entries(device);
    await edit("Comfort");
    await choose("clock");
    expect(input("time").value).toBe("");
    await submit();
    const hour = () => input("time").closest("[data-time-select]")?.querySelector("select");
    await expect.poll(() => hour()?.getAttribute("aria-invalid")).toBe("true");
    await expect.poll(() => document.activeElement).toBe(hour());
    expect(await storedTiming(device, "Comfort")).toEqual({ time: clockAt(-360), timing: typed });
    expect(await entries(device)).toEqual(saved);

    await pickTime(() => input("time"), "12:15");
    await submit();
    await expect.poll(FORM).toBeNull();
    expect(await storedTiming(device, "Comfort")).toEqual({ time: "12:15", timing: null });
    expect(await entries(device)).toHaveLength(saved.length + 1);
  });

  test("adding with Next dose at's hour cleared is refused under Every few hours only: at a time and as needed, where it's hidden, save", async () => {
    const device = await openWith();
    for (const [name, choice, type] of [
      ["Clock", "clock", undefined],
      ["Comfort", "asNeeded", "asNeeded"],
    ] as const) {
      await addPass();
      await choose("interval");
      await userEvent.fill(input("name"), name);
      await userEvent.fill(input(FIELD.everyHours), "4");
      await clearHour();
      await submit();
      await expect.element(unfinished()).toBeVisible();
      expect(await passRows(device, name)).toEqual([]);
      await choose(choice);
      await submit();
      await expect.poll(FORM).toBeNull();
      const { timing } = await storedTiming(device, name);
      expect((timing as { type: string } | null)?.type).toBe(type);
      expect(await passRows(device, name)).toHaveLength(1);
    }
  });

  test("in Spanish its day comes before its month; for a recipient in another zone the zone shows after the time, and the moment typed there is saved", async () => {
    await applyLanguage("es");
    onTestFinished(async () => {
      await applyLanguage("en");
    });
    const device = await open({ url: NEW_PASS, extra: [fx.recipient({ timeZone: "Asia/Tokyo" })] });
    await choose("interval");
    await userEvent.fill(input("name"), "Comfort");
    await userEvent.fill(input(FIELD.everyHours), "4");
    const parts = () =>
      [...(nextDosePart("day")?.parentElement?.querySelectorAll<HTMLElement>("[data-type]") ?? [])]
        .map((el) => el.dataset.type)
        .filter((type) => type !== "literal");
    await expect.poll(parts).toEqual(expect.arrayContaining(["day", "month", "year", "timeZoneName"]));
    expect(parts().slice(0, 3)).toEqual(["day", "month", "year"]);
    expect(parts().at(-1)).toBe("timeZoneName");
    for (const [type, text] of Object.entries({ day: "10", month: "06", year: "2027" })) {
      await userEvent.click(await found(() => nextDosePart(type)));
      await userEvent.keyboard(text);
    }
    const hour = () => nextDosePart("hour");
    await userEvent.click(await found(hour));
    await userEvent.keyboard("09");
    await userEvent.keyboard("00");
    await submit();
    await expect.poll(FORM).toBeNull();
    expect((await storedTiming(device, "Comfort")).timing).toMatchObject({
      startsAt: zonedInstant("2027-06-10", "09:00", "Asia/Tokyo").toISOString(),
    });
  });

  test("a dose synced while the sheet is open changes no default under the user's hands", async () => {
    const device = await openWith(COMFORT, PA, QB, ...FIRST);
    await edit("Comfort");
    for (const dose of SECOND) await device.sync(dose);
    await device.settle();
    await userEvent.fill(input(FIELD.everyHours), "3");
    // From the 04:05 dose the sheet opened on.
    await expect.poll(nextDose).toBe(shownAt(-355 + 180));
  });

  test("a stopped medication's dose counts toward the last round", async () => {
    const threeDays = 3 * 24 * 60;
    const start = { ...every4, startsAt: clockMoment(-threeDays) };
    const STOPPED = fx.medication({
      name: "Stopped",
      status: "completed",
      schedule: { type: "scheduled", slots: [{ passId: COMFORT_ID }] },
      updatedAt: clockMoment(-60),
    });
    await openWith(
      { ...COMFORT, row: { ...COMFORT.row, time: clockAt(0), timing: JSON.stringify(start) } },
      PA,
      STOPPED,
      given(STOPPED, 0, 5 - threeDays),
    );
    await edit("Comfort");
    await userEvent.fill(input(FIELD.everyHours), "3");
    await expect.poll(nextDose).toBe(shownAt(5 - threeDays + 180));
  });

  test("a clock one to every 4 hours starts 4 hours after its last due time", async () => {
    const NINE = medicationPass({ name: "Nine", time: clockAt(-60), sortOrder: 3 });
    const IN_NINE = timed(NINE.id, "Rb");
    const device = await openWith(NINE, IN_NINE);
    await edit("Nine");
    expect(chosen()).toBe("clock");
    await choose("interval");
    await userEvent.fill(input(FIELD.everyHours), "4");
    await expect.poll(nextDose).toBe(shownAt(180));
    await submit();
    await expect.poll(FORM).toBeNull();
    expect(await storedTiming(device, "Nine")).toEqual({
      time: clockAt(-60),
      timing: {
        type: "interval",
        everyMinutes: 240,
        from: "due",
        startsAt: new Date(clockMoment(180)).toISOString(),
      },
    });
    expect(await entries(device)).toHaveLength(1);
  });

  test("a form opened on a clock one that another device has made an interval saves its time as At a time; with a medication that has another slot, the refusal names it (to every few hours, then to as needed) and takes focus, and nothing changes", async () => {
    const device = await openWith();
    await edit("Morning");
    const synced = JSON.stringify(every4);
    await device.sync({ ...MORNING, row: { ...MORNING.row, timing: synced } });
    await device.settle();
    expect((await storedTiming(device, "Morning")).timing).toEqual(every4);
    await fillForm({ time: "09:00" });
    await expect.poll(FORM).toBeNull();
    expect(await storedTiming(device, "Morning")).toEqual({ time: "09:00", timing: null });
    const written = await entries(device);
    const queuedBefore = await device.queued();

    await edit("Morning");
    await choose("interval");
    await userEvent.fill(input(FIELD.everyHours), "4");
    await submit();
    const alert = await found(() => FORM()?.querySelector("[role=alert]"));
    const issue = passOtherSlotsIssue(
      [
        {
          name: "Metformin",
          schedule: { type: "scheduled", slots: [{ passId: MORNING.id }, { passId: EVENING.id }] },
        },
      ],
      MORNING.id,
    );
    expect(alert.textContent).toBe(issue?.message ?? "no issue");
    await expect.poll(() => document.activeElement).toBe(alert.parentElement);
    expect(await storedTiming(device, "Morning")).toEqual({ time: "09:00", timing: null });
    expect(await entries(device)).toEqual(written);
    expect(await device.queued()).toEqual(queuedBefore);

    await choose("asNeeded");
    await submit();
    const asNeeded = passOtherSlotsIssue(
      [
        {
          name: "Metformin",
          schedule: { type: "scheduled", slots: [{ passId: MORNING.id }, { passId: EVENING.id }] },
        },
      ],
      MORNING.id,
      { type: "asNeeded" },
    );
    expect(asNeeded?.message).toContain("as needed");
    await expect.poll(() => FORM()?.querySelector("[role=alert]")?.textContent).toBe(asNeeded?.message);
    expect(await storedTiming(device, "Morning")).toEqual({ time: "09:00", timing: null });
    expect(await entries(device)).toEqual(written);
    expect(await device.queued()).toEqual(queuedBefore);
  });

  describe("as needed", () => {
    test("every 4 hours to as needed and back is one save each, an entry each; the edit opens on As needed", async () => {
      const device = await openComfort();
      await edit("Comfort");
      await choose("asNeeded");
      await userEvent.fill(input(FIELD.maxPerDay), "4");
      await userEvent.fill(input(FIELD.minHours), "4");
      await submit();
      await expect.poll(FORM).toBeNull();
      expect(await storedTiming(device, "Comfort")).toEqual({ time: clockAt(-360), timing: kit });
      await expect
        .poll(() => row("Comfort")?.querySelector("[data-pass-timing]")?.textContent)
        .toBe(passTimingText(kit));
      expect(await entries(device)).toHaveLength(1);

      await edit("Comfort");
      expect(chosen()).toBe("asNeeded");
      expect(input(FIELD.maxPerDay).closest("[hidden]")).toBeNull();
      expect(input(FIELD.maxPerDay).value).toBe("4");
      expect(input(FIELD.minHours).value).toBe("4");
      await choose("interval");
      await userEvent.fill(input(FIELD.everyHours), "4");
      await userEvent.click(await found(() => radio(FIELD.intervalFrom, "given")));
      await typeNextDose(shownAt(60));
      await submit();
      await expect.poll(FORM).toBeNull();
      expect((await storedTiming(device, "Comfort")).timing).toEqual({
        ...every4,
        startsAt: new Date(clockMoment(60)).toISOString(),
      });
      expect(await entries(device)).toHaveLength(2);
    });

    test("saved untouched, an as-needed one writes nothing", async () => {
      const KIT = medicationPass({ name: "Kit", time: "09:00", timing: JSON.stringify(kit), sortOrder: 3 });
      const device = await openWith(KIT, timed(KIT.id, "Rc"));
      await edit("Kit");
      await submit();
      await expect.poll(FORM).toBeNull();
      expect(await storedTiming(device, "Kit")).toEqual({ time: "09:00", timing: kit });
      expect(await device.queued()).toEqual([]);
    });
  });

  describe("a sheet opened before another device's change", () => {
    const iso = (minutes: number) => new Date(clockMoment(minutes)).toISOString();
    const every3 = { ...every4, everyMinutes: 180 };
    const NINE = medicationPass({ name: "Nine", time: clockAt(-60), sortOrder: 3 });
    const IN_NINE = timed(NINE.id, "Rb");
    type Pass = typeof COMFORT;
    type Device = Awaited<ReturnType<typeof open>>;
    /** Another device's save of `pass`: its row changes under the sheet, with no entry here. */
    const elsewhere = async (device: Device, pass: Pass, row: Partial<Pass["row"]>) => {
      await device.sync({ ...pass, row: { ...pass.row, ...row } });
      await device.settle();
    };
    /** What's saved under `name`, with no entry written here. */
    const keeps = async (device: Device, name: string, when: { time: string; timing: unknown }) => {
      await expect.poll(FORM).toBeNull();
      expect(await storedTiming(device, name)).toEqual(when);
      expect(await entries(device)).toEqual([]);
    };
    const openEvery4 = () => openWith(COMFORT, PA, QB, ...FIRST, ...SECOND);
    const atNine = () => openWith(NINE, IN_NINE);

    // A rename keeping a newer clock time, or an interval's newer hours, anchor or start: "the
    // recipient's zone changing under the sheet…" below (a rename after newer hours), and
    // passActions.test.ts's changedForm (a rename sends the name alone, never the timing).
    test("a rename keeps a clock one made an interval", async () => {
      const device = await atNine();
      await edit("Nine");
      await elsewhere(device, NINE, { timing: JSON.stringify(every3) });
      await fillForm({ name: "Ninish" });
      await keeps(device, "Ninish", { time: clockAt(-60), timing: every3 });
    });

    test("a rename keeps a newer timing's text this build can't read", async () => {
      const device = await openEvery4();
      await edit("Comfort");
      const timing = JSON.stringify({ type: "lunar", phase: "full" });
      await elsewhere(device, COMFORT, { timing });
      await fillForm({ name: "Ease" });
      await expect.poll(FORM).toBeNull();
      expect((await passRows(device, "Ease"))[0]?.timing).toBe(timing);
      expect(await entries(device)).toEqual([]);
    });

    test("an interval's choice, hours and next dose changed and put back are unchanged", async () => {
      const device = await openEvery4();
      await edit("Comfort");
      await elsewhere(device, COMFORT, { timing: JSON.stringify(every3) });
      await choose("clock");
      await pickTime(() => input("time"), "12:15");
      await choose("interval");
      await userEvent.fill(input(FIELD.everyHours), "6");
      await userEvent.fill(input(FIELD.everyHours), "4");
      await typeNextDose(shownAt(200));
      await typeNextDose(shownAt(130));
      await fillForm({ name: "Ease" });
      await keeps(device, "Ease", { time: clockAt(-360), timing: every3 });
    });

    test("a clock one's choice and time changed and put back are unchanged", async () => {
      const device = await atNine();
      await edit("Nine");
      await elsewhere(device, NINE, { time: "09:45" });
      await choose("interval");
      await userEvent.fill(input(FIELD.everyHours), "6");
      await choose("clock");
      await pickTime(() => input("time"), "13:30");
      await fillForm({ name: "Ninish", time: clockAt(-60) });
      await keeps(device, "Ninish", { time: "09:45", timing: null });
    });

    test("the recipient's zone changing under the sheet doesn't count as a change", async () => {
      const device = await openEvery4();
      await edit("Comfort");
      await elsewhere(device, COMFORT, { timing: JSON.stringify(every3) });
      await device.sync(fx.recipient({ timeZone: "Asia/Tokyo" }));
      await device.settle();
      await fillForm({ name: "Ease" });
      await keeps(device, "Ease", { time: clockAt(-360), timing: every3 });
    });

    test("a retime keeps a newer name, and writes one entry", async () => {
      const device = await atNine();
      await edit("Nine");
      await elsewhere(device, NINE, { name: "Ninish" });
      await fillForm({ time: "09:45" });
      await expect.poll(FORM).toBeNull();
      expect(await storedTiming(device, "Ninish")).toEqual({ time: "09:45", timing: null });
      expect(await entries(device)).toHaveLength(1);
    });

    test("changed hours save as chosen here, the whole timing", async () => {
      const device = await openEvery4();
      await edit("Comfort");
      await elsewhere(device, COMFORT, { timing: JSON.stringify({ ...every3, from: "due" }) });
      await userEvent.fill(input(FIELD.everyHours), "6");
      await submit();
      await expect.poll(FORM).toBeNull();
      const timing = { ...every4, everyMinutes: 360, startsAt: iso(-110 + 360) };
      expect(await storedTiming(device, "Comfort")).toEqual({ time: clockAt(-360), timing });
      expect(await entries(device)).toHaveLength(1);
    });

    test("an interval's time, shown empty, saves as picked, the stored one too", async () => {
      const device = await openEvery4();
      await edit("Comfort");
      await elsewhere(device, COMFORT, { timing: JSON.stringify(every3) });
      await choose("clock");
      await fillForm({ time: clockAt(-360) });
      await expect.poll(FORM).toBeNull();
      expect(await storedTiming(device, "Comfort")).toEqual({ time: clockAt(-360), timing: null });
      expect(await entries(device)).toHaveLength(1);
    });
  });

  test.each(["caretaker", "viewer"] as const)(
    "an interval row sorts by its current round, or its stored time with none (%s)",
    async (role) => {
      // Stored at 04:00, its round at 12:10; nothing is in Bare, stored at 05:00.
      const bare = medicationPass({
        name: "Bare",
        time: "05:00",
        timing: JSON.stringify(every4),
        sortOrder: 3,
      });
      await open({ role, extra: [ZONE, COMFORT, PA, QB, ...FIRST, ...SECOND, bare] });
      const names = () => rows().map((li) => li.querySelector("[data-pass-name]")?.textContent);
      await expect.poll(names).toEqual(["Bare", "Morning", "Comfort", "Evening"]);
      const menus = row("Comfort")?.querySelectorAll("button[aria-label^='Actions']");
      expect(menus).toHaveLength(role === "viewer" ? 0 : 1);
    },
  );
});

test("a pass's clock reads at 3:1 on what it sits on, light and dark", async () => {
  await open({ theme: "light" });
  const icon = await found(() => row("Morning")?.querySelector("span[aria-hidden] > svg"));
  const light = getComputedStyle(icon).color;
  expect(textContrast(icon)).toBeGreaterThanOrEqual(3);
  document.documentElement.dataset.theme = "dark";
  await expect.poll(() => getComputedStyle(icon).color).not.toBe(light);
  await expect.poll(() => icon.getAnimations({ subtree: true }).length).toBe(0);
  expect(textContrast(icon)).toBeGreaterThanOrEqual(3);
});

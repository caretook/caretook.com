import type { LabKey, ScanRow } from "@caretook/data/domain";
import type { ReviewRow, ReviewRules } from "~/lib/scan/reviewRows";
import type { ComponentProps } from "react";
import type { ReviewDay, ReviewSaved } from "./ScanReview";

import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { blankPart, typeDay } from "../../../test/dayField";
import { found } from "../../../test/found";
import { LabReportReview } from "../entry/LabReportReview";
import { ScanReview } from "./ScanReview";

// The check in its three sections (`ReviewRowQuestions.sections`), with made-up rows that have a day.

type Key = "name" | "size" | "day";
type Row = ScanRow<Key>;
const DAY = "2026-03-04";
const row = (name: string, unsure: Key[] = [], more: Partial<Row> & { day?: string | null } = {}): Row => {
  const { day = DAY, ...rest } = more;
  return {
    reading: { values: { name, size: "12", ...(day && { day }) }, unsure },
    source: `${name} 12 as printed`,
    ...(unsure.length > 0 && { doubt: "unsure" as const, byField: true as const }),
    ...rest,
  };
};
const RULES: ReviewRules<Key> = { name: "name", isHere: () => false, same: ({ name }) => name ?? "" };

const open = async (rows: readonly Row[], day?: ReviewDay<Key>) => {
  const save = vi.fn<(rows: readonly ReviewRow<Key>[]) => Promise<ReviewSaved>>();
  save.mockResolvedValue({ ok: true });
  await render(
    <ScanReview<Key>
      found={rows}
      fields={[
        { key: "name", label: "Name" },
        { key: "size", label: "Size" },
      ]}
      rules={RULES}
      rowQuestions={{
        of: ({ values, unsure, source }) =>
          (["name", "size"] as const)
            .filter((key) => unsure.includes(key))
            .map((key) => ({
              key,
              ask: `What ${key}?`,
              label: key,
              printed: source,
              answers: [{ value: values[key] ?? "" }],
            })),
        sections: true,
      }}
      groups={{
        of: ({ day }) => day ?? "",
        title: (day) => `On ${day}`,
        by: "day",
        count: (count) => `${count} things`,
        confirm: (day, rows, alone) => ({
          ask: `${day}, right for ${rows.length}?`,
          label: "Day",
          yes: "Yes",
          other: "Another",
          ...(!alone && { title: rows.map(({ name }) => name).join(", ") }),
        }),
      }}
      words={{
        title: "What the page held",
        add: (count) => `Add ${count} things`,
        summary: ({ name }) => name ?? "",
      }}
      day={day}
      save={save}
      onSaved={vi.fn()}
      onCancel={vi.fn()}
    />,
  );
  await found(() => document.querySelector("[data-scan-review]"));
  return save;
};
const asks = () =>
  [...document.querySelectorAll<HTMLElement>("[data-scan-ask]")].map((one) => one.dataset.scanAsk);
const press = async (selector: string) =>
  userEvent.click(page.elementLocator(await found(() => document.querySelector<HTMLElement>(selector))));
const ticks = () =>
  [...document.querySelectorAll("[data-scan-row]")].map((one) => one.getAttribute("data-scan-row"));
const primary = () => document.querySelector("[data-scan-save]")?.textContent;
const links = () =>
  [...document.querySelectorAll<HTMLElement>("[data-scan-to]")].map((one) => [
    one.dataset.scanTo,
    parseInt(one.textContent),
  ]);
const saved = (save: Awaited<ReturnType<typeof open>>) =>
  save.mock.calls[0]?.[0].map(({ values }) => [values.name, values.day]);
const CLEAR = ["Alpha", "Bravo", "Charlie", "Delta", "Echo"];

test("what was read clearly stands first and open, then what is asked, then the other lines, closed and asking nothing", async () => {
  const save = await open([
    row("Hotel", ["size"]),
    ...CLEAR.map((name) => row(name)),
    row("India", [], { doubt: "missed" }),
  ]);
  expect(links()).toEqual([
    ["ticked", 5],
    ["to-check", 1],
    ["others", 1],
  ]);
  await expect.element(page.getByRole("checkbox", { name: "Add Echo" })).toBeVisible();
  const alpha = await found(() => document.querySelector("[data-scan-line='1']"));
  const asked = await found(() => document.querySelector("[data-scan-ask='0-size']"));
  const others = await found(() => document.querySelector<HTMLDetailsElement>("[data-scan-part=others]"));
  const follows = (a: Node, b: Node) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  expect([follows(alpha, asked), follows(asked, others), others.open]).toEqual([true, true, false]);
  // Its count opens it, and a tap adds a line.
  await press("[data-scan-to=others]");
  await userEvent.click(page.getByRole("checkbox", { name: "Add India" }));
  await press("[data-scan-save]");
  await expect.poll(() => saved(save)?.map(([name]) => name)).toEqual([...CLEAR, "India"]);
});

test("one day in doubt is asked once: a tap says it for every row, one with a question of its own too", async () => {
  const save = await open([...CLEAR.map((name) => row(name, ["day"])), row("Hotel", ["size", "day"])]);
  // The day, and Hotel's size: no row asks about its day. The rest show their tick, and none is saved before it is said.
  expect(asks()).toEqual([`day-${DAY}`, "5-size"]);
  expect(ticks()).toEqual(CLEAR.map(() => "ticked"));
  expect(primary()).toBe("2 to check");
  await press("[data-scan-save]");
  await expect
    .poll(() => document.activeElement?.closest<HTMLElement>("[data-scan-ask]")?.dataset.scanAsk)
    .toBe(`day-${DAY}`);
  expect(save).not.toHaveBeenCalled();
  expect(links()).toEqual([
    ["ticked", 5],
    ["to-check", 2],
  ]);
  await press(`[data-scan-ask='day-${DAY}'] [data-scan-answer='${DAY}']`);
  await expect.poll(primary).toBe("Add 5 things");
  await press("[data-scan-ask='5-size'] [data-scan-answer]");
  await expect.poll(ticks).toEqual([...CLEAR, "Hotel"].map(() => "ticked"));
  await press("[data-scan-save]");
  await expect.poll(() => saved(save)).toEqual([...CLEAR, "Hotel"].map((name) => [name, DAY]));
});

test("another day is taken by every row at once, and the answer can be changed", async () => {
  const save = await open(["Alpha", "Bravo"].map((name) => row(name, ["day"])));
  await press("[data-scan-answer=other]");
  await typeDay(`scan-day-${DAY}`, "2026-05-06");
  await expect.poll(primary).toBe("Add 2 things");
  // Asked again by a tap on it, the day as printed is one tap away.
  await press(`[data-scan-answered='day-${DAY}'] button`);
  await press(`[data-scan-answer='${DAY}']`);
  await expect
    .poll(() => document.querySelector<HTMLElement>("[data-scan-day-of]")?.dataset.scanDayOf)
    .toBe(DAY);
  await press(`[data-scan-answered='day-${DAY}'] button`);
  await press("[data-scan-answer=other]");
  await typeDay(`scan-day-${DAY}`, "2026-05-07");
  await press("[data-scan-save]");
  await expect
    .poll(() => saved(save))
    .toEqual([
      ["Alpha", "2026-05-07"],
      ["Bravo", "2026-05-07"],
    ]);
});

test("a day turned down or erased is saved for no row: the button goes to the question until a whole day stands", async () => {
  const save = await open(["Alpha", "Bravo"].map((name) => row(name, ["day"])));
  await press(`[data-scan-answer='${DAY}']`);
  await expect.poll(primary).toBe("Add 2 things");
  await press(`[data-scan-answered='day-${DAY}'] button`);
  await press("[data-scan-answer=other]");
  await expect.poll(primary).toBe("1 to check");
  await press("[data-scan-save]");
  await typeDay(`scan-day-${DAY}`, "2026-05-06");
  await expect.poll(primary).toBe("Add 2 things");
  // Half a day is no day either.
  await blankPart(`scan-day-${DAY}`, "year");
  await press("[data-scan-save]");
  expect(save).not.toHaveBeenCalled();
  for (const part of ["month", "day"] as const) await blankPart(`scan-day-${DAY}`, part);
  await expect.poll(primary).toBe("1 to check");
  await press("[data-scan-save]");
  expect(save).not.toHaveBeenCalled();
  await typeDay(`scan-day-${DAY}`, "2026-05-07");
  await expect.poll(primary).toBe("Add 2 things");
  await press("[data-scan-save]");
  await expect
    .poll(() => saved(save))
    .toEqual([
      ["Alpha", "2026-05-07"],
      ["Bravo", "2026-05-07"],
    ]);
});

/** A lab result as read, on a day in doubt unless `sure`. */
const result = (name: string, day: string, sure = false): ScanRow<LabKey> => ({
  reading: {
    values: { name, result: "90", unit: "mg/dL", low: "70", high: "99", day },
    unsure: sure ? [] : ["day"],
  },
  source: `${name} 90 mg/dL 70 - 99`,
  ...(!sure && { doubt: "unsure" as const, byField: true as const }),
});
const ENTRY_DAY = "2026-03-05";
test.each([
  ["a new entry, one date", false, false],
  ["a new entry, two dates", false, true],
  ["a stored entry, one date", true, false],
  // It holds Glucose on its own day: the page's, of another day, is no such row while two dates stand.
  ["a stored entry, two dates", true, true],
])("after Another day left empty no lab row is saved or dropped: %s", async (_, stored, two) => {
  const save = vi.fn<ComponentProps<typeof LabReportReview>["save"]>().mockResolvedValue({ ok: true });
  const rows = [
    result("Glucose", DAY),
    result("Calcium", DAY),
    ...(two ? [result("Sodium", ENTRY_DAY, true)] : []),
    // Listed as a past result: it opens unticked, and the person ticks it.
    { ...result("Potassium", DAY), doubt: "past" as const, byField: undefined },
  ];
  await render(
    <LabReportReview
      listed={{ found: rows, onDays: new Set() }}
      into={{
        isNew: !stored,
        results: stored ? [{ name: two ? "Glucose" : "Albumin", value: 80 }] : [],
        day: ENTRY_DAY,
      }}
      today={ENTRY_DAY}
      save={save}
      onSaved={vi.fn()}
      onCancel={vi.fn()}
    />,
  );
  await press("[data-scan-to=others]");
  await userEvent.click(page.getByRole("checkbox", { name: /Potassium/ }));
  await press(`[data-scan-answer='${DAY}']`);
  await press(`[data-scan-answered='day-${DAY}'] button`);
  await press("[data-scan-answer=other]");
  await expect.poll(primary).toBe("1 to check");
  await press("[data-scan-save]");
  expect(ticks()).toEqual(rows.map(() => "ticked"));
  expect(save).not.toHaveBeenCalled();
  await typeDay(`scan-day-${DAY}`, "2026-05-07");
  await expect.poll(primary).toBe(`Add ${rows.length} results`);
  await press("[data-scan-save]");
  await expect.poll(() => save.mock.calls[0]?.[0].added).toBe(rows.length);
});

test("a row with a day of its own is asked apart, by its name, and the page's answer leaves it", async () => {
  await open([...CLEAR.map((name) => row(name, ["day"])), row("Hotel", ["day"], { day: "2026-02-01" })]);
  expect(asks()).toEqual([`day-${DAY}`, "day-2026-02-01"]);
  expect(document.querySelector("[data-scan-ask='day-2026-02-01']")?.textContent).toContain("Hotel");
  await press(`[data-scan-ask='day-${DAY}'] [data-scan-answer='${DAY}']`);
  await expect.poll(asks).toEqual(["day-2026-02-01"]);
  // Hotel's own day still holds the save.
  expect(primary()).toBe("1 to check");
});

test("a page that names no day asks it first among what is to check, and the count goes to it", async () => {
  await open(
    CLEAR.map((name) => row(name, ["day"], { day: null })),
    { label: "Day", value: null, settles: "day" },
  );
  expect(asks()).toEqual([]);
  expect(links()).toEqual([
    ["ticked", 5],
    ["to-check", 1],
  ]);
  await press("[data-scan-save]");
  await expect.poll(() => !!document.activeElement?.closest("[data-scan-day]")).toBe(true);
  await typeDay("scan-day", DAY);
  await expect.poll(primary).toBe("Add 5 things");
  expect(links()).toEqual([["ticked", 5]]);
  // Emptied again, it is asked again.
  for (const part of ["year", "month", "day"] as const) await blankPart("scan-day", part);
  await expect.poll(primary).toBe("1 to check");
  await typeDay("scan-day", DAY);
  await expect.poll(primary).toBe("Add 5 things");
});

test("a row ticked off before the day is said stays off, and a look at a row says nothing of its day", async () => {
  const save = await open(["Alpha", "Bravo", "Charlie"].map((name) => row(name, ["day"])));
  await userEvent.click(page.getByRole("checkbox", { name: "Add Bravo" }));
  await expect.poll(ticks).toEqual(["ticked", "unticked", "ticked"]);
  await userEvent.click(page.getByRole("button", { name: "Edit Name, Charlie" }));
  await press("[data-scan-done]");
  expect(primary()).toBe("1 to check");
  await press(`[data-scan-answer='${DAY}']`);
  await expect.poll(primary).toBe("Add 2 things");
  await press("[data-scan-save]");
  await expect.poll(() => saved(save)?.map(([name]) => name)).toEqual(["Alpha", "Charlie"]);
});

test("a page of nothing but other lines opens them", async () => {
  await open([row("India", [], { doubt: "missed" })]);
  expect(document.querySelector<HTMLDetailsElement>("[data-scan-part=others]")?.open).toBe(true);
  expect(links()).toEqual([["others", 1]]);
});

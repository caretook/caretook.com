import type { LabKey, ScanRow } from "@caretook/data/domain";
import type { ReviewRow, ReviewRules } from "~/lib/scan/reviewRows";
import type { ComponentProps } from "react";
import type { ReviewDay, ReviewSaved } from "./ScanReview";

import { readLabReport } from "@caretook/data/domain";
import { MemoryRouter } from "react-router";
import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup, render } from "vitest-browser-react";
import { blankPart, dayError, dayPart, typeDay } from "../../../test/dayField";
import { found } from "../../../test/found";
import { contactQuestions } from "~/lib/providers/contactQuestions";
import { labsOnDays } from "~/lib/timeline/labScan";
import { LabReportReview } from "../entry/LabReportReview";
import { ScanReview } from "./ScanReview";

// The check in its sections, with made-up rows that have a day.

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

/** `has`: what the group has under this name, which a row of it would change. */
const open = async (rows: readonly Row[], day?: ReviewDay<Key>, has?: string) => {
  const save = vi.fn<(rows: readonly ReviewRow<Key>[]) => Promise<ReviewSaved>>();
  save.mockResolvedValue({ ok: true });
  await render(
    <ScanReview<Key>
      found={rows}
      fields={[
        { key: "name", label: "Name" },
        { key: "size", label: "Size" },
      ]}
      rules={has ? { ...RULES, isHere: ({ name }) => (name === has ? "other" : false) } : RULES}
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
        ...(has && {
          update: ({ values: { name, size = "" } }) =>
            name === has
              ? { note: `${has} is here`, changes: [{ key: "size", label: "Size", text: size, heard: size }] }
              : null,
        }),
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
/** The sections but Checked, each with its count: of what is to check, how much is left. */
const parts = () =>
  [...document.querySelectorAll<HTMLElement>("[data-scan-part]:not([data-scan-part=checked])")].map((one) => {
    const [at, of] = one.querySelector("[data-scan-at]")?.textContent.match(/\d+/g) ?? [];
    return [one.dataset.scanPart, at ? Number(of) - Number(at) + 1 : parseInt(one.textContent)];
  });
const checked = () =>
  [...document.querySelectorAll<HTMLElement>("[data-scan-answered-thing]")].map(
    (one) => one.dataset.scanAnsweredThing,
  );
const saved = (save: Awaited<ReturnType<typeof open>>) =>
  save.mock.calls[0]?.[0].map(({ values }) => [values.name, values.day]);
const CLEAR = ["Alpha", "Bravo", "Charlie", "Delta", "Echo"];

test("what was read clearly stands first and open, then what is asked, then the other lines, closed and asking nothing", async () => {
  const save = await open([
    row("Hotel", ["size"]),
    ...CLEAR.map((name) => row(name)),
    row("India", [], { doubt: "missed" }),
  ]);
  expect(parts()).toEqual([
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
  // A tap opens it, and one adds a line.
  await press("[data-scan-part=others] summary");
  await userEvent.click(page.getByRole("checkbox", { name: "Add India" }));
  await press("[data-scan-save]");
  await expect.poll(() => saved(save)?.map(([name]) => name)).toEqual([...CLEAR, "India"]);
});

test("a row that would change what the group has is asked after those that ask, and an untick later asks nothing", async () => {
  await open(
    [row("Zulu"), row("Hotel", ["size"]), row("Alpha"), row("India", [], { doubt: "missed" })],
    undefined,
    "Zulu",
  );
  expect(parts()).toEqual([
    ["ticked", 1],
    ["to-check", 2],
    ["others", 1],
  ]);
  await press("[data-scan-ask='1-size'] [data-scan-answer]");
  await expect.poll(() => parts()[1]).toEqual(["to-check", 1]);
  expect(document.querySelector("[data-scan-now]")?.textContent).toContain("Zulu is here");
  await press("[data-scan-now] [data-scan-yes]");
  await expect.poll(checked).toEqual(["row-0", "row-1"]);
  expect(parts().map(([part]) => part)).toEqual(["ticked", "others"]);
  // Unticked by hand it is the person's answer, and no look again.
  const zulu = page.getByRole("checkbox", { name: "Update Zulu" });
  await userEvent.click(zulu);
  await expect.element(zulu).not.toBeChecked();
  expect(parts().map(([part]) => part)).toEqual(["ticked", "others"]);
  expect(primary()).toBe("Add 2 things");
});

test("one day in doubt is asked once: a tap says it for every row, one with a question of its own too", async () => {
  const save = await open([...CLEAR.map((name) => row(name, ["day"])), row("Hotel", ["size", "day"])]);
  // The day, and Hotel's size: no row asks about its day. The rest show their tick, and none is saved before it is said.
  expect(asks()).toEqual([`day-${DAY}`]);
  expect(ticks()).toEqual(CLEAR.map(() => "ticked"));
  expect(primary()).toBe("2 to check");
  await press("[data-scan-save]");
  await expect
    .poll(() => document.activeElement?.closest<HTMLElement>("[data-scan-ask]")?.dataset.scanAsk)
    .toBe(`day-${DAY}`);
  expect(save).not.toHaveBeenCalled();
  expect(parts()).toEqual([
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
  // The card stays under the typing, until it is said to be that day.
  expect(checked()).toEqual([]);
  await press("[data-scan-use-day]");
  await expect.poll(checked).toEqual([`confirm-${DAY}`]);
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
  await press("[data-scan-part=others] summary");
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

/** A lab check on an entry of `ENTRY_DAY`: a stored one that holds `has`, else a new one; `onDays`: the group's. */
const openLabs = async (
  found: ScanRow<LabKey>[],
  has: string[],
  onDays: Parameters<typeof labsOnDays>[0] = [],
) => {
  const save = vi.fn<ComponentProps<typeof LabReportReview>["save"]>().mockResolvedValue({ ok: true });
  await render(
    <LabReportReview
      listed={{ found, onDays: labsOnDays(onDays) }}
      into={{ isNew: !has.length, results: has.map((name) => ({ name, value: 80 })), day: ENTRY_DAY }}
      today={ENTRY_DAY}
      save={save}
      onSaved={vi.fn()}
      onCancel={vi.fn()}
    />,
  );
  return save;
};

test("a stored entry and one date on the page, doubted on some rows: no day is asked and all go on the entry", async () => {
  const save = await openLabs([result("Calcium", DAY, true), result("Glucose", DAY)], ["Albumin"]);
  await expect.poll(primary).toBe("Add 2 results");
  expect(asks()).toEqual([]);
  await press("[data-scan-save]");
  await expect.poll(() => save.mock.calls[0]?.[0]).toMatchObject({ mineAdded: 2, added: 2, others: [] });
});

test("an unread line under a date that reads two ways stands with the other lines alone, and takes the answer", async () => {
  const two = (name: string, more: Partial<ScanRow<LabKey>> = {}): ScanRow<LabKey> => ({
    reading: { values: { name, result: "4.1", dayAsked: "03/04/2026\n0" }, unsure: ["day"] },
    source: `${name} 4.1`,
    doubt: "unsure",
    byField: true,
    ...more,
  });
  const save = await openLabs([two("Sodium"), two("Potassium", { doubt: "missed", byField: undefined })], []);
  await expect.poll(parts).toEqual([
    ["to-check", 1],
    ["others", 1],
  ]);
  await press("[data-scan-pick-group='2026-03-04']");
  await expect.poll(primary).toBe("Add 1 result");
  await press("[data-scan-part=others] summary");
  await userEvent.click(page.getByRole("checkbox", { name: /Potassium/ }));
  await expect.poll(primary).toBe("Add 2 results");
  await press("[data-scan-save]");
  await expect.poll(() => save.mock.calls[0]?.[0]).toMatchObject({ added: 2, day: "2026-03-04", others: [] });
});

test("an unread line of no known day changes nothing of where a stored entry's one-date page goes", async () => {
  const unread: ScanRow<LabKey> = {
    reading: { values: { name: "Potassium" }, unsure: ["day"] },
    source: "Potassium ~~",
    doubt: "missed",
  };
  const save = await openLabs(
    [result("Calcium", DAY, true), result("Albumin", DAY, true), unread],
    ["Albumin"],
  );
  // One date, so its Albumin is the one the entry holds.
  await expect.poll(primary).toBe("Add 1 result");
  await press("[data-scan-save]");
  await expect.poll(() => save.mock.calls[0]?.[0]).toMatchObject({ mineAdded: 1, others: [] });
});

test("an unread line alone under a second date says that date, and is saved on it, never on the stored entry", async () => {
  const unread: ScanRow<LabKey> = {
    reading: { values: { name: "Potassium", result: "4.1", day: "2026-06-15" }, unsure: ["day"] },
    source: "Potassium ~~",
    doubt: "missed",
  };
  const save = await openLabs([result("Calcium", ENTRY_DAY, true), unread], ["Albumin"]);
  await press("[data-scan-part=others] summary");
  expect(document.querySelector("[data-scan-part=others]")?.textContent).toMatch(/Jun\w* 15/);
  await userEvent.click(page.getByRole("checkbox", { name: /Potassium/ }));
  await expect.poll(primary).toBe("Add 2 results");
  await press("[data-scan-save]");
  await expect
    .poll(() => save.mock.calls[0]?.[0])
    .toMatchObject({ mineAdded: 1, others: [{ day: "2026-06-15", results: [{ name: "Potassium" }] }] });
});

const HEAD = "Test\tResult\tUnits\tReference Range";
const [ONE, UNREAD, BESIDE] = [
  "Sodium\t140\tmmol/L\t135-145",
  "Potassium\t\tmmol/L\t3.5-5.1",
  "Chloride\t101\tmmol/L\t98-107",
];
const [FIRST, SECOND] = ["Collected: 12/01/2026", "Collected: 06/15/2026"];
// A birth's date with a day over 12 leaves the page's own order of day and month unknown.
const FOREIGN = "DOB: 25/12/1950";
test.each([
  ["alone under a second date", [FIRST, HEAD, ONE, SECOND, HEAD, UNREAD], null],
  [
    "under a second date with a row beside it",
    [FIRST, HEAD, ONE, SECOND, HEAD, UNREAD, BESIDE],
    "2026-06-15",
  ],
  [
    "alone under a second date that reads two ways",
    [FOREIGN, "Collected: 03/04/2026", HEAD, ONE, "Collected: 05/06/2026", HEAD, UNREAD],
    null,
  ],
  ["with another date over it", [FIRST, HEAD, ONE, "Reported: 12/02/2026", UNREAD], null],
])(
  "an unread line %s is saved on the day of the row beside it, or on the one it asks itself",
  async (_, lines, day) => {
    for (const stored of [false, true]) {
      const read = readLabReport({ lines: lines.map((text) => ({ text })), barcodes: [] });
      const save = await openLabs(read, stored ? ["Albumin"] : []);
      // The days the page asks, one after the other, are right as printed.
      for (;;) {
        const name = document.querySelector<HTMLElement>("[data-scan-now] [data-scan-ask^=day-]")?.dataset
          .scanAsk;
        if (!name) break;
        await press(`[data-scan-ask="${name}"] [data-scan-answer="${name.slice(4)}"]`);
        await expect.poll(checked).toContain(`confirm-${name.slice(4)}`);
      }
      await press("[data-scan-part=others] summary");
      const tick = page.getByRole("checkbox", { name: /Potassium/ });
      await userEvent.click(tick);
      const fill = async (key: string, value: string) =>
        userEvent.fill(
          page.elementLocator(
            await found(() => document.querySelector<HTMLElement>(`[data-scan-box=${key}]`)),
          ),
          value,
        );
      // With no day of its own a tick asks for it, there in the row.
      if (day) await press("[data-scan-add=result]");
      else await fill("day", "2026-06-15");
      await fill("result", "4.1");
      await press("[data-scan-done]");
      await expect.element(tick).toBeChecked();
      await press("[data-scan-save]");
      await expect.poll(() => save.mock.calls.length).toBe(1);
      const plan = save.mock.calls[0]![0];
      const on = (name: string) =>
        plan.mine.some((one) => one.name === name)
          ? (plan.day ?? ENTRY_DAY)
          : plan.others.find(({ results }) => results.some((one) => one.name === name))?.day;
      expect(on("Potassium")).toBe("2026-06-15");
      expect(on("Sodium")).not.toBe("2026-06-15");
      await cleanup();
    }
  },
);

test("an unread line on a page with no date goes where the page's rows go: the day picked once, or the stored entry", async () => {
  for (const stored of [false, true]) {
    const read = readLabReport({ lines: [HEAD, ONE, UNREAD].map((text) => ({ text })), barcodes: [] });
    const save = await openLabs(read, stored ? ["Albumin"] : []);
    if (!stored) await typeDay("scan-day", "2026-06-15");
    await press("[data-scan-part=others] summary");
    await userEvent.click(page.getByRole("checkbox", { name: /Potassium/ }));
    await press("[data-scan-add=result]");
    await userEvent.fill(
      page.elementLocator(await found(() => document.querySelector<HTMLElement>("[data-scan-box=result]"))),
      "4.1",
    );
    await press("[data-scan-done]");
    await press("[data-scan-save]");
    await expect
      .poll(() => save.mock.calls[0]?.[0])
      .toMatchObject({ added: 2, others: [], ...(!stored && { day: "2026-06-15" }) });
    await cleanup();
  }
});

test("an unread line of another day than the entry's is offered, though the entry holds its test", async () => {
  const lines = [FIRST, HEAD, ONE, SECOND, HEAD, UNREAD].map((text) => ({ text }));
  await openLabs(readLabReport({ lines, barcodes: [] }), ["Potassium"]);
  expect(document.querySelector("[data-scan-part=others]")?.textContent).toContain("Potassium");
  expect(document.querySelector("[data-scan-here]")).toBeNull();
  // Its day said, it is still another day's, and Done ticks it.
  await press("[data-scan-part=others] summary");
  const tick = page.getByRole("checkbox", { name: /Potassium/ });
  await userEvent.click(tick);
  for (const [key, value] of [
    ["day", "2026-06-15"],
    ["result", "4.1"],
  ] as const)
    await userEvent.fill(
      page.elementLocator(await found(() => document.querySelector<HTMLElement>(`[data-scan-box=${key}]`))),
      value,
    );
  await press("[data-scan-done]");
  await expect.element(tick).toBeChecked();
});

test("another day said brings back a row the group had under the day in doubt, under its question; the day as read folds it again", async () => {
  const save = await openLabs(
    [result("Glucose", DAY), result("Calcium", DAY)],
    [],
    [{ name: "Glucose", day: DAY }],
  );
  const back = () => document.querySelector("[data-scan-came-back]")?.textContent ?? "";
  const folded = () => document.querySelector("[data-scan-here]")?.textContent ?? "";
  await expect.poll(folded).toContain("Glucose");
  expect(primary()).toBe("1 to check");
  await press("[data-scan-answer=other]");
  // No day said yet: it stays where it was.
  await expect.poll(folded).toContain("Glucose");
  expect(back()).toBe("");
  await typeDay(`scan-day-${DAY}`, "2026-05-07");
  await expect.poll(back).toContain("Glucose");
  expect(folded()).toBe("");
  expect(primary()).toBe("Add 2 results");
  await press("[data-scan-use-day]");
  // Opened to be edited, it stays there, in sight.
  await userEvent.click(page.getByRole("button", { name: /Glucose/ }).first());
  await expect
    .poll(() => document.querySelector("[data-scan-came-back] [data-scan-box]")?.checkVisibility())
    .toBe(true);
  await press("[data-scan-done]");
  await press(`[data-scan-answered='day-${DAY}'] button`);
  await press(`[data-scan-answer='${DAY}']`);
  await expect.poll(folded).toContain("Glucose");
  expect(back()).toBe("");
  expect(primary()).toBe("Add 1 result");
  await press("[data-scan-save]");
  await expect.poll(() => save.mock.calls[0]?.[0].added).toBe(1);
});

test("while an opened Another day is blank Add waits, though the entry holds its row by the days as they stand", async () => {
  const other = "2026-02-01";
  const save = await openLabs([result("Glucose", DAY), result("Calcium", other)], ["Glucose"]);
  await press(`[data-scan-ask='day-${DAY}'] [data-scan-answer='${DAY}']`);
  await press(`[data-scan-ask='day-${other}'] [data-scan-answer=other]`);
  // The page now has one date, so its Glucose is the one the entry holds.
  await typeDay(`scan-day-${other}`, DAY);
  await press("[data-scan-use-day]");
  await expect.poll(primary).toBe("Add 1 result");
  await press(`[data-scan-answered='day-${DAY}'] button`);
  await press(`[data-scan-ask='day-${DAY}'] [data-scan-answer=other]`);
  await expect.poll(primary).toBe("1 to check");
  await press("[data-scan-save]");
  expect(save).not.toHaveBeenCalled();
  await typeDay(`scan-day-${DAY}`, "2026-05-07");
  await expect.poll(primary).toBe("Add 2 results");
  await press("[data-scan-save]");
  await expect.poll(() => save.mock.calls[0]?.[0].added).toBe(2);
});

test("a row with a day of its own is asked apart, by its name, and the page's answer leaves it", async () => {
  await open([...CLEAR.map((name) => row(name, ["day"])), row("Hotel", ["day"], { day: "2026-02-01" })]);
  expect(asks()).toEqual([`day-${DAY}`]);
  await press(`[data-scan-ask='day-${DAY}'] [data-scan-answer='${DAY}']`);
  await expect.poll(asks).toEqual(["day-2026-02-01"]);
  expect(document.querySelector("[data-scan-ask='day-2026-02-01']")?.textContent).toContain("Hotel");
  // Hotel's own day still holds the save.
  expect(primary()).toBe("1 to check");
});

test("a page that names no day asks it first among what is to check, and the count goes to it", async () => {
  const save = await open(
    CLEAR.map((name) => row(name, ["day"], { day: null })),
    { label: "Day", value: null, settles: "day" },
  );
  expect(asks()).toEqual([]);
  expect(parts()).toEqual([
    ["ticked", 5],
    ["to-check", 1],
  ]);
  await press("[data-scan-save]");
  await expect.poll(() => !!document.activeElement?.closest("[data-scan-day]")).toBe(true);
  await typeDay("scan-day", DAY);
  await expect.poll(primary).toBe("Add 5 things");
  await press("[data-scan-use-day]");
  await expect.poll(parts).toEqual([["ticked", 5]]);
  await press("[data-scan-part=checked] [data-scan-reopen]");
  // Half a day is no day: the field says so, and nothing is saved.
  await blankPart("scan-day", "year");
  await press("[data-scan-save]");
  await expect
    .poll(() => document.querySelector("[data-scan-day]")?.textContent)
    .toMatch(/finish|complete|full/i);
  expect(save).not.toHaveBeenCalled();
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
  expect(parts()).toEqual([["others", 1]]);
});

/** A result that may be urine's or blood's, in one group of its page. */
const either = (name: string, doubt?: "past", group = "0.3"): ScanRow<LabKey> => ({
  reading: {
    values: {
      name,
      result: doubt ? "80" : "90",
      day: doubt ? "2026-01-01" : DAY,
      specimenAsked: `urine\n${group}\n${name}\nUrine`,
    },
    unsure: [],
  },
  source: `${name} 90`,
  ...(doubt && { doubt }),
});
const over = "[data-scan-ask^=over-]";
const says = () => document.querySelector("[data-scan-review]")?.textContent ?? "";

test("an earlier result in a group asked row by row says whose it is before its tick", async () => {
  const save = await openLabs([either("Creatinine"), either("Creatinine", "past")], []);
  await press(`${over} [data-scan-answer=opens]`);
  await press("[data-scan-ask='0-specimen'] [data-scan-answer=urine]");
  await press("[data-scan-part=others] summary");
  await userEvent.click(page.getByRole("checkbox", { name: /Creatinine$/ }));
  await expect.poll(ticks).toEqual(["ticked", "unticked"]);
  await press("[data-scan-ask='1-specimen'] [data-scan-answer=urine]");
  await expect.poll(ticks).toEqual(["ticked", "ticked"]);
  await press("[data-scan-save]");
  await expect.poll(() => save.mock.calls[0]?.[0].added).toBe(2);
  expect(JSON.stringify(save.mock.calls[0]?.[0]).match(/Creatinine, Urine/g)).toHaveLength(2);
});

test("an answer taken back leaves no row ticked, an earlier one the person ticked neither", async () => {
  await openLabs([either("Creatinine"), either("Creatinine", "past")], []);
  await press(`${over} [data-scan-answer=urine]`);
  await press("[data-scan-part=others] summary");
  await userEvent.click(page.getByRole("checkbox", { name: /Creatinine, Urine/ }).last());
  await expect.poll(ticks).toEqual(["ticked", "ticked"]);
  await press("[data-scan-answered^=over-] button");
  await press(`${over} [data-scan-answer=opens]`);
  await expect.poll(() => document.querySelectorAll("[data-scan-row=ticked]").length).toBe(0);
  expect(says()).not.toContain("Creatinine, Urine");
});

/** What stands under Checked, from the top: a group's answer line as "–", a row by its name. */
const standing = () =>
  [
    ...document.querySelectorAll<HTMLElement>(
      "[data-scan-part=checked] :is([data-scan-answered^=over-], [data-scan-value=name])",
    ),
  ].map((one) => (one.dataset.scanValue ? one.textContent.trim() : "–"));
const nameIt = async (id: number, name: string) => {
  const card = await found(() => document.querySelector<HTMLElement>(`[data-scan-ask='${id}-specimen']`));
  await userEvent.click(page.elementLocator(card).getByRole("button", { name: "Other", exact: true }));
  await userEvent.fill(
    await found(() => document.querySelector<HTMLInputElement>("[data-scan-other-box]")),
    name,
  );
  await userEvent.click(page.getByRole("button", { name: "Use this" }));
};

test("a row named by hand stays in its place under its group's answer, never under another's", async () => {
  await openLabs([either("Creatinine"), either("Protein"), either("Sodium", undefined, "0.7")], []);
  await press(`${over} [data-scan-answer=opens]`);
  await nameIt(0, "Zorb");
  await press("[data-scan-ask='1-specimen'] [data-scan-answer=urine]");
  await press(`${over} [data-scan-answer=blood]`);
  await expect.poll(standing).toEqual(["–", "Sodium", "–", "Zorb", "Protein, Urine"]);
  // The group answered anew leaves the name the person gave.
  await press("[data-scan-over='0.3'] [data-scan-answered^=over-] button");
  await press("[data-scan-over='0.3'] [data-scan-answer=blood]");
  await expect.poll(standing).toEqual(["–", "Sodium", "–", "Zorb", "Protein"]);
});

test("a group with every row named by hand stands before another's answer, in the page's order", async () => {
  await openLabs([either("Creatinine"), either("Protein"), either("Sodium", undefined, "0.7")], []);
  await press(`${over} [data-scan-answer=opens]`);
  await nameIt(0, "Zorb");
  await nameIt(1, "Zilch");
  await press(`${over} [data-scan-answer=blood]`);
  await expect.poll(standing).toEqual(["Zorb", "Zilch", "–", "Sodium"]);
});

test("a row renamed after its group's one answer is still shown, as it is still to be saved", async () => {
  const save = await openLabs([either("Creatinine"), either("Protein")], []);
  const rename = async (at: number, name: string) => {
    const names = () =>
      document.querySelectorAll<HTMLElement>("[data-scan-part=checked] [data-scan-value=name]");
    await userEvent.click(page.elementLocator(await found(() => names()[at])));
    const box = await found(() => document.querySelector<HTMLInputElement>("[data-scan-open] input:focus"));
    await userEvent.fill(box, name);
    await press("[data-scan-done]");
  };
  await press(`${over} [data-scan-answer=blood]`);
  await expect.poll(standing).toEqual(["–", "Creatinine", "Protein"]);
  await rename(0, "Zorb");
  await expect.poll(standing).toEqual(["–", "Zorb", "Protein"]);
  await rename(1, "Zilch");
  await expect.poll(standing).toEqual(["Zorb", "Zilch"]);
  await press("[data-scan-save]");
  await expect.poll(() => save.mock.calls[0]?.[0].mine.map(({ name }) => name)).toEqual(["Zorb", "Zilch"]);
});

test("a check opened again goes on row by row where some were answered so", async () => {
  const rows = [either("Creatinine"), either("Sodium")];
  let kept: readonly ReviewRow<LabKey>[] = [];
  const show = (from?: readonly ReviewRow<LabKey>[]) =>
    render(
      <LabReportReview
        listed={{ found: rows, onDays: new Set() }}
        into={{ isNew: true, results: [], day: ENTRY_DAY }}
        today={ENTRY_DAY}
        kept={from}
        keep={(now) => (kept = now)}
        save={vi.fn()}
        onSaved={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
  await show();
  await press(`${over} [data-scan-answer=opens]`);
  await press("[data-scan-ask='0-specimen'] [data-scan-answer=urine]");
  await userEvent.click(page.getByRole("button", { name: "Cancel", exact: true }));
  await expect.poll(() => kept.length).toBe(2);
  await cleanup();
  await show(kept);
  await press("[data-scan-ask='1-specimen'] [data-scan-answer=blood]");
  await expect.poll(says).toContain("Creatinine, Urine");
  expect(says()).not.toContain("Sodium, Urine");
  // With each name the person's own, nothing is asked over them.
  expect(document.querySelector(over)).toBeNull();
});

test("only an earlier result in doubt in its group says whose it is before its tick", async () => {
  await openLabs([either("Creatinine", "past")], []);
  await userEvent.click(page.getByRole("checkbox", { name: /Creatinine$/ }));
  await expect.poll(ticks).toEqual(["unticked"]);
  await press("[data-scan-ask='0-specimen'] [data-scan-answer=urine]");
  await expect.poll(ticks).toEqual(["ticked"]);
  expect(says()).toContain("Creatinine, Urine");
});

test("a check opened again keeps two answers of one group apart", async () => {
  const rows = [either("Creatinine"), either("Sodium")];
  let kept: readonly ReviewRow<LabKey>[] = [];
  const show = (from?: readonly ReviewRow<LabKey>[]) =>
    render(
      <LabReportReview
        listed={{ found: rows, onDays: new Set() }}
        into={{ isNew: true, results: [], day: ENTRY_DAY }}
        today={ENTRY_DAY}
        kept={from}
        keep={(now) => (kept = now)}
        save={vi.fn()}
        onSaved={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
  await show();
  await press(`${over} [data-scan-answer=opens]`);
  await press("[data-scan-ask='0-specimen'] [data-scan-answer=urine]");
  await press("[data-scan-ask='1-specimen'] [data-scan-answer=blood]");
  await userEvent.click(page.getByRole("button", { name: "Cancel", exact: true }));
  await expect.poll(() => kept.map(({ values }) => values.name)).toEqual(["Creatinine, Urine", "Sodium"]);
  await cleanup();
  await show(kept);
  // The group says "Other", never one row's answer for both.
  await expect
    .poll(() => document.querySelector("[data-scan-answered^=over-]")?.textContent)
    .toContain("Other");
});

test("one left out with its name in doubt asks that too before it is ticked", async () => {
  const doubted = either("Creatnine");
  await openLabs(
    [{ ...doubted, reading: { ...doubted.reading, unsure: ["name"] }, doubt: "unsure", byField: true }],
    [],
  );
  await press(`${over} [data-scan-answer=opens]`);
  await press("[data-scan-leave-out]");
  await userEvent.click(page.getByRole("checkbox", { name: /Creatnine/ }));
  await press("[data-scan-ask='0-specimen'] [data-scan-answer=urine]");
  await expect.poll(() => document.querySelector("[data-scan-ask='0-name']")).not.toBeNull();
  expect(ticks()).not.toContain("ticked");
});

test("a name in doubt is offered by its listed name once it is said whose it is", async () => {
  const doubted = either("Creatnine");
  await openLabs(
    [{ ...doubted, reading: { ...doubted.reading, unsure: ["name"] }, doubt: "unsure", byField: true }],
    [],
  );
  await press(`${over} [data-scan-answer=urine]`);
  await expect
    .poll(() => document.querySelector("[data-scan-ask='0-name']")?.textContent)
    .toContain("Creatinine, Urine");
  expect(ticks()).not.toContain("ticked");
});

const cardShows = () =>
  document.querySelector<HTMLElement>("[data-scan-part=to-check]")?.checkVisibility() ?? null;
/** The questions in sight. */
const shown = () =>
  [...document.querySelectorAll<HTMLElement>("[data-scan-ask]")]
    .filter((one) => one.checkVisibility())
    .map((one) => one.dataset.scanAsk);
const said = (key: string) => `[data-scan-answered-thing='${key}'] [data-scan-reopen]`;

test("a day cleared in part is not taken by Use this day, nor by going on to the next thing", async () => {
  await open([row("Alpha", ["day"]), row("Bravo", ["day"]), row("Hotel", ["size"])]);
  await press("[data-scan-answer=other]");
  await typeDay(`scan-day-${DAY}`, "2026-05-06");
  await blankPart(`scan-day-${DAY}`, "year");
  for (const on of ["[data-scan-use-day]", "[data-scan-need-look]"]) {
    await press(on);
    await expect.poll(() => dayError(`scan-day-${DAY}`)).not.toBeNull();
    expect(checked()).toEqual([]);
  }
  await typeDay(`scan-day-${DAY}`, "2026-05-07");
  await press("[data-scan-use-day]");
  await expect.poll(checked).toEqual([`confirm-${DAY}`]);
});

test("while an answered row is changed the card that asks is out of sight, and is back with what was typed in it", async () => {
  await open([row("Hotel", ["size"]), row("India", ["size"])]);
  await press("[data-scan-ask='0-size'] [data-scan-answer]");
  await press("[data-scan-ask='1-size'] [data-scan-other]");
  const box = () =>
    document.querySelector<HTMLInputElement>("[data-scan-ask='1-size'] [data-scan-other-box]");
  await userEvent.fill(await found(box), "77");
  await press(said("row-0"));
  await expect.poll(cardShows).toBe(false);
  await press("[data-scan-done]");
  await expect.poll(cardShows).toBe(true);
  expect(box()?.value).toBe("77");
  await expect
    .poll(() => document.activeElement?.closest("[data-scan-ask]")?.textContent)
    .toContain("What size?");
});

test("the count brings the card back from an answer left as it stood, and from a row that asks again", async () => {
  await open([row("Alpha", ["day"]), row("Hotel", ["size"]), row("India", ["size"])]);
  await press(`[data-scan-answer='${DAY}']`);
  await press(said(`confirm-${DAY}`));
  await expect.poll(cardShows).toBe(false);
  await press("[data-scan-need-look]");
  await expect.poll(cardShows).toBe(true);
  await press("[data-scan-now] [data-scan-leave-out]");
  await press(said("row-1"));
  await expect.poll(cardShows).toBe(false);
  await press("[data-scan-need-look]");
  await expect.poll(cardShows).toBe(true);
  expect(shown()).toEqual(["2-size"]);
  // Once more, it goes to the one that asks again.
  await press("[data-scan-need-look]");
  await expect.poll(shown).toEqual(["1-size"]);
});

test("of two left out and asked again, the one tapped last shows alone, then the other", async () => {
  await open(["Hotel", "India", "Juliet"].map((name) => row(name, ["size"])));
  await press("[data-scan-now] [data-scan-leave-out]");
  await expect.poll(shown).toEqual(["1-size"]);
  await press("[data-scan-now] [data-scan-leave-out]");
  await expect.poll(shown).toEqual(["2-size"]);
  await press(said("row-0"));
  await expect.poll(shown).toEqual(["0-size"]);
  await press(said("row-1"));
  await expect.poll(shown).toEqual(["1-size"]);
  await press("[data-scan-ask='1-size'] [data-scan-answer]");
  await expect.poll(shown).toEqual(["0-size"]);
});

test("a day half cleared on its card is kept while another is changed, and says so once it is back", async () => {
  const later = "2026-03-09";
  await open([row("Alpha", ["day"]), row("Bravo", ["day"], { day: later })]);
  await press(`[data-scan-answer='${DAY}']`);
  await press("[data-scan-now] [data-scan-answer=other]");
  await typeDay(`scan-day-${later}`, "2026-05-06");
  await blankPart(`scan-day-${later}`, "year");
  await press(said(`confirm-${DAY}`));
  await expect.poll(cardShows).toBe(false);
  await press("[data-scan-need-look]");
  await expect.poll(cardShows).toBe(true);
  await press(said(`confirm-${DAY}`));
  await press(`[data-scan-answered-thing='confirm-${DAY}'] [data-scan-answer='${DAY}']`);
  await expect.poll(cardShows).toBe(true);
  await press("[data-scan-use-day]");
  await expect.poll(() => dayError(`scan-day-${later}`)).not.toBeNull();
  expect(checked()).toEqual([`confirm-${DAY}`]);
});

test("the page's day opened again holds the card back until it is said", async () => {
  await open([row("Alpha", ["day"], { day: null }), row("Hotel", ["size"])], {
    label: "Day",
    value: null,
    settles: "day",
  });
  await typeDay("scan-day", DAY);
  await press("[data-scan-use-day]");
  await expect.poll(cardShows).toBe(true);
  await press(said("day"));
  await expect.poll(cardShows).toBe(false);
  await press("[data-scan-use-day]");
  await expect.poll(cardShows).toBe(true);
});

test("what was typed for a row is kept while what is asked over it is asked again", async () => {
  const lab = either("Creatinine");
  const rows: ScanRow<LabKey>[] = [
    { ...lab, reading: { ...lab.reading, unsure: ["result"] }, doubt: "unsure", byField: true },
  ];
  let kept: readonly ReviewRow<LabKey>[] | undefined;
  const show = () =>
    render(
      <LabReportReview
        listed={{ found: rows, onDays: new Set() }}
        into={{ isNew: true, results: [], day: ENTRY_DAY }}
        today={ENTRY_DAY}
        kept={kept}
        keep={(now) => (kept = now)}
        save={vi.fn()}
        onSaved={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
  await show();
  const box = () =>
    document.querySelector<HTMLInputElement>("[data-scan-ask='0-result'] [data-scan-other-box]");
  await press(`${over} [data-scan-answer=blood]`);
  await press("[data-scan-ask='0-result'] [data-scan-other]");
  await userEvent.fill(await found(box), "77");
  await press("[data-scan-answered^=over-] button");
  await press(`${over} [data-scan-answer=opens]`);
  await press("[data-scan-ask='0-specimen'] [data-scan-answer=blood]");
  expect((await found(box)).value).toBe("77");
  // Left while the other is asked again, it is there at the next look too.
  await press("[data-scan-answered-thing='over-0.3'] [data-scan-reopen]");
  await press(`${over} [data-scan-answer=opens]`);
  await userEvent.click(page.getByRole("button", { name: "Cancel", exact: true }));
  await expect.poll(() => kept?.length).toBe(1);
  await cleanup();
  await show();
  await press("[data-scan-now] [data-scan-answer=blood]");
  expect((await found(box)).value).toBe("77");
});

test("Change on a row takes the place of a day opened again", async () => {
  await open([row("Alpha", ["day"]), row("Hotel", ["size"]), row("India", ["size"])]);
  await press(`[data-scan-answer='${DAY}']`);
  await press("[data-scan-now] [data-scan-leave-out]");
  await press(said(`confirm-${DAY}`));
  await expect.poll(shown).toEqual([`day-${DAY}`]);
  await press(said("row-1"));
  await expect.poll(shown).toEqual(["1-size"]);
});

test("Save brings a half-cleared day in sight, though another day is open", async () => {
  const later = "2026-03-09";
  const save = await open([row("Alpha", ["day"]), row("Bravo", ["day"], { day: later })]);
  await press(`[data-scan-answer='${DAY}']`);
  await press(`[data-scan-answer='${later}']`);
  await press(said(`confirm-${DAY}`));
  await press(`[data-scan-ask='day-${DAY}'] [data-scan-answer=other]`);
  await typeDay(`scan-day-${DAY}`, "2026-05-06");
  await blankPart(`scan-day-${DAY}`, "year");
  await press(said(`confirm-${later}`));
  await press(`[data-scan-ask='day-${later}'] [data-scan-answer=other]`);
  await typeDay(`scan-day-${later}`, "2026-05-07");
  await press("[data-scan-save]");
  await expect.poll(() => dayError(`scan-day-${DAY}`)).not.toBeNull();
  await expect.poll(() => dayPart(`scan-day-${DAY}`, "year")?.checkVisibility()).toBe(true);
  expect(save).not.toHaveBeenCalled();
});

test("a box's words just taken as an answer aren't typed again at the next look", async () => {
  let kept: readonly ReviewRow<LabKey>[] | undefined;
  const lab = result("Calcium", DAY);
  await render(
    <LabReportReview
      listed={{
        found: [{ ...lab, reading: { ...lab.reading, unsure: ["result"] }, doubt: "unsure", byField: true }],
        onDays: new Set(),
      }}
      into={{ isNew: true, results: [], day: ENTRY_DAY }}
      today={ENTRY_DAY}
      keep={(now) => (kept = now)}
      onSkip={vi.fn()}
      save={vi.fn()}
      onSaved={vi.fn()}
      onCancel={vi.fn()}
    />,
  );
  await press("[data-scan-ask='0-result'] [data-scan-other]");
  await userEvent.keyboard("2.350");
  await press("[data-scan-skip]");
  // Taken, and still asked: it may be two numbers.
  await expect.poll(() => kept?.[0]?.values.result).toBe("2.350");
  expect(kept?.[0]?.unsure).toContain("result");
  expect(kept?.[0]?.typed).toBeUndefined();
});

test("what was typed for a name taken out is handed over with the row", async () => {
  let kept: readonly ReviewRow<Key>[] | undefined;
  const show = () =>
    render(
      <MemoryRouter>
        <ScanReview<Key>
          found={[row("Alpha"), row("Bravo", ["name"])]}
          kept={kept}
          keep={(now) => (kept = now)}
          fields={[
            { key: "name", label: "Name" },
            { key: "size", label: "Size" },
          ]}
          rules={RULES}
          rowQuestions={{
            of: ({ values, unsure, source }) =>
              contactQuestions(
                { values: { name: values.name }, unsure: unsure.includes("name") ? ["name"] : [], source },
                {
                  ask: (key) => `What ${key}?`,
                  job: { ask: (title) => `Is ${title} the name?`, yes: "Yes" },
                  label: (key) => key,
                  kinds: [],
                  leaveOut: "Leave it out",
                },
              ).map((asked) => ({ ...asked, key: "name" as const })),
          }}
          words={{ title: "Page", add: (count) => `Add ${count}`, summary: ({ name }) => name ?? "" }}
          readAs={{
            as: "contacts",
            ways: [
              { id: "contacts", label: "Contacts" },
              { id: "text", label: "Text" },
            ],
            onChange: vi.fn(),
          }}
          save={vi.fn()}
          onSaved={vi.fn()}
          onCancel={vi.fn()}
        />
      </MemoryRouter>,
    );
  await show();
  const box = () =>
    document.querySelector<HTMLInputElement>("[data-scan-ask='1-name'] [data-scan-other-box]");
  await press("[data-scan-ask='1-name'] [data-scan-answer=Bravo]");
  await press("[data-scan-line='1'] [data-scan-value=name]");
  await userEvent.clear(
    page.elementLocator(
      await found(() => document.querySelector<HTMLElement>("[data-scan-open] input:focus")),
    ),
  );
  await press("[data-scan-done]");
  // With no name to offer, its box stands open.
  await userEvent.fill(page.elementLocator(await found(box)), "Bravo Two");
  await press("[data-scan-read-as] button");
  await userEvent.click(page.getByRole("menuitemradio", { name: "Text" }));
  await expect.poll(() => kept?.[1]?.typed).toEqual({ name: "Bravo Two" });
  expect(kept?.[1]?.unsure).toEqual([]);
  await cleanup();
  await show();
  expect((await found(box)).value).toBe("Bravo Two");
});

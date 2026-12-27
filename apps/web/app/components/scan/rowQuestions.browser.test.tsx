import type { ScanRow } from "@caretook/data/domain";
import type { ReviewRow, ReviewRules } from "~/lib/scan/reviewRows";
import type { ReviewDay, ReviewSaved } from "./ScanReview";

import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { leaveRow, reviewRows, tickRows } from "~/lib/scan/reviewRows";
import { found } from "../../../test/found";
import { ScanReview } from "./ScanReview";

// What a page's rows ask, with made-up rows of three fields.

type Key = "name" | "size" | "color" | "day";
type Row = ScanRow<Key>;
const row = (name: string, unsure: Key[] = [], more: Partial<Row> = {}): Row => ({
  reading: { values: { name, size: "12", color: "red" }, unsure },
  source: `${name} 12 red as printed`,
  ...(unsure.length > 0 && { doubt: "unsure" as const, byField: true as const }),
  ...more,
});
const RULES: ReviewRules<Key> = { name: "name", isHere: () => false, same: ({ name }) => name ?? "" };

const open = async (
  rows: readonly Row[],
  {
    day,
    kept,
    has,
  }: {
    day?: ReviewDay<Key>;
    kept?: readonly ReviewRow<Key>[];
    /** What the group has under this name: a row of it would change its size. */ has?: string;
  } = {},
) => {
  const save =
    vi.fn<
      (rows: readonly ReviewRow<Key>[], left: number, all: unknown, day?: string) => Promise<ReviewSaved>
    >();
  save.mockResolvedValue({ ok: true });
  await render(
    <ScanReview<Key>
      found={rows}
      fields={[
        { key: "name", label: "Name" },
        { key: "size", label: "Size" },
        { key: "color", label: "Color" },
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
              answers: [{ value: values[key] ?? "" }, { value: `${values[key]}0` }],
            })),
        fold: true,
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
      kept={kept}
      save={save}
      onSaved={vi.fn()}
      onCancel={vi.fn()}
    />,
  );
  await found(() => document.querySelector("[data-scan-review]"));
  return save;
};
const names = (part: string) =>
  [...document.querySelectorAll(`${part} [data-scan-row]`)].map((one) => [
    one.querySelector("[data-scan-value=name]")?.textContent,
    one.getAttribute("data-scan-row"),
  ]);
const asks = () =>
  [...document.querySelectorAll<HTMLElement>("[data-scan-ask]")].map((one) => one.dataset.scanAsk);
const press = async (selector: string) =>
  userEvent.click(page.elementLocator(await found(() => document.querySelector<HTMLElement>(selector))));
const count = () => document.querySelector<HTMLElement>("[data-scan-need-look]")?.dataset.scanNeedLook;
const saved = (save: Awaited<ReturnType<typeof open>>) =>
  save.mock.calls[0]?.[0].map(({ values }) => [values.name, values.size]);

test("rows in doubt stand first, a question at a time; the last answer ticks the row where it stands", async () => {
  const save = await open([row("Alpha"), row("Bravo", ["name", "size"]), row("Charlie", ["size"])]);
  expect(asks()).toEqual(["1-name", "2-size"]);
  expect(count()).toBe("2");
  await press("[data-scan-ask='1-name'] [data-scan-answer='Bravo']");
  await expect.poll(asks).toEqual(["1-size", "2-size"]);
  // The button tapped is gone: the focus went on to the row's next question.
  await expect.poll(() => document.activeElement?.closest("[data-scan-ask]")).not.toBeNull();
  await press("[data-scan-ask='1-size'] [data-scan-answer='120']");
  await expect.poll(asks).toEqual(["2-size"]);
  expect(names("[data-scan-part=check]")).toEqual([["Bravo", "ticked"]]);
  // One still open is left out, said before Save and told to it.
  expect(document.querySelector("[data-scan-left-out]")?.textContent).toMatch(/^1 /);
  await press("[data-scan-save]");
  await expect
    .poll(() => saved(save))
    .toEqual([
      ["Alpha", "12"],
      ["Bravo", "120"],
    ]);
  expect(save.mock.calls[0]?.[1]).toBe(1);
});

test("a row left out stays out through Tick all and an edit beside it; its own tick asks it again", async () => {
  const rows = [
    row("Bravo", ["size"]),
    ...["Alpha", "Delta", "Echo", "Foxtrot", "Golf"].map((name) => row(name)),
  ];
  await open(rows, { kept: tickRows(reviewRows(rows, RULES), [1, 2, 3, 4, 5], false) });
  await press("[data-scan-leave-out]");
  await expect.poll(asks).toEqual([]);
  expect(count()).toBeUndefined();
  await press("[data-scan-tick-all]");
  await expect
    .poll(() => names("[data-scan-part=unticked]").every(([, tick]) => tick === "ticked"))
    .toBe(true);
  expect(names("[data-scan-part=check]")).toEqual([["Bravo", "unticked"]]);
  // A doubt is never taken unsaid: the tick brings the question back.
  await userEvent.click(page.getByRole("checkbox", { name: "Add Bravo" }));
  await expect.poll(asks).toEqual(["0-size"]);
});

test("forty past results ask nothing, in doubt or not", async () => {
  await open([
    row("Alpha"),
    ...Array.from({ length: 40 }, (_, i) => row(`Past ${i}`, i % 2 ? ["size"] : [], { doubt: "past" })),
  ]);
  expect(asks()).toEqual([]);
  expect(count()).toBeUndefined();
});

test("a row doubted as a whole, or in a value nothing asks about, asks whether to add it", async () => {
  const save = await open([
    row("Alpha", [], { doubt: "unsure" }),
    row("Bravo", ["color"]),
    row("Charlie", ["color"]),
  ]);
  expect(asks()).toEqual(["0-row", "1-row", "2-row"]);
  // What would be added is in sight.
  expect(document.querySelector("[data-scan-ask='1-row']")?.textContent).toContain("Color: red");
  await press("[data-scan-ask='0-row'] [data-scan-answer=yes]");
  await press("[data-scan-ask='1-row'] [data-scan-answer=yes]");
  await press("[data-scan-ask='2-row'] [data-scan-answer=fix]");
  await userEvent.fill(page.getByLabelText("Color"), "blue");
  await press("[data-scan-done]");
  await expect.poll(asks).toEqual([]);
  await press("[data-scan-save]");
  await expect
    .poll(() => save.mock.calls[0]?.[0].map(({ values }) => values.color))
    .toEqual(["red", "red", "blue"]);
});

test("the foot's count goes to the next question, and from the last back to the first", async () => {
  await open(["Alpha", "Bravo", "Charlie"].map((name) => row(name, ["size"])));
  const at = () => document.activeElement?.closest<HTMLElement>("[data-scan-ask]")?.dataset.scanAsk;
  for (const name of ["0-size", "1-size", "2-size", "0-size"]) {
    await press("[data-scan-need-look]");
    await expect.poll(at).toBe(name);
  }
});

test("rows read clearly fold from four, only while something is asked, and open with a tap", async () => {
  const clear = ["Alpha", "Bravo", "Charlie", "Delta"].map((name) => row(name));
  const save = await open([...clear, row("Echo", ["size"])]);
  const fold = await found(() => document.querySelector<HTMLDetailsElement>("[data-scan-clearly]"));
  expect([fold.dataset.scanClearly, fold.open]).toEqual(["4", false]);
  await userEvent.click(page.getByText("Show all"));
  await expect.element(page.getByRole("checkbox", { name: "Add Delta" })).toBeVisible();
  // A refusal of a row in the fold opens it.
  await userEvent.click(page.getByText("Show less"));
  save.mockResolvedValueOnce({ failed: "Alpha can't be added", row: 0 });
  await press("[data-scan-save]");
  await expect.element(page.getByText("Alpha can't be added")).toBeVisible();
});

test("with nothing to ask, or three read clearly, none is folded", async () => {
  await open(["Alpha", "Bravo", "Charlie", "Delta"].map((name) => row(name)));
  expect(document.querySelector("[data-scan-clearly]")).toBeNull();
  expect(names("")).toHaveLength(4);
});

test("a half-typed day holds Save and says so; rows that don't need the day don't wait for it", async () => {
  const save = await open(
    [
      row("Alpha"),
      {
        reading: { values: { name: "Bravo" }, unsure: ["day"] },
        source: "Bravo",
        doubt: "unsure",
        byField: true,
      },
    ],
    { day: { label: "Date", value: null, settles: "day" } },
  );
  // Only the page's day is asked: Bravo waits for it, and Alpha doesn't.
  expect(asks()).toEqual([]);
  expect(document.querySelector("[data-scan-pick-day]")).toBeNull();
  const part = await found(() => document.querySelector<HTMLElement>("[data-scan-day] [role=spinbutton]"));
  await userEvent.click(page.elementLocator(part));
  await userEvent.keyboard("12");
  await press("[data-scan-save]");
  await expect
    .poll(() => document.querySelector("[data-scan-day]")?.textContent)
    .toMatch(/finish|complete|full/i);
  expect(save).not.toHaveBeenCalled();
});

test("words left in Other go with Save; a row they don't finish holds it, for its next question", async () => {
  const save = await open([row("Alpha"), row("Bravo", ["size", "color"]), row("Charlie", ["size"])]);
  await press("[data-scan-ask='2-size'] [data-scan-other]");
  await userEvent.keyboard("15");
  await press("[data-scan-ask='1-size'] [data-scan-other]");
  await userEvent.keyboard("14");
  await press("[data-scan-save]");
  // Both are taken, and Bravo still asks: nothing is saved without it unsaid.
  await expect.poll(asks).toEqual(["1-row"]);
  expect(save).not.toHaveBeenCalled();
  await press("[data-scan-save]");
  await expect
    .poll(() => saved(save))
    .toEqual([
      ["Alpha", "12"],
      ["Charlie", "15"],
    ]);
});

test("a row left out at an earlier look asks again at its tick", async () => {
  const rows = [row("Alpha"), row("Bravo", ["size"])];
  await open(rows, { kept: leaveRow(reviewRows(rows, RULES), 1, true) });
  expect(asks()).toEqual([]);
  await userEvent.click(page.getByRole("checkbox", { name: "Add Bravo" }));
  await expect.poll(asks).toEqual(["1-size"]);
  expect(names("[data-scan-part=check]")).toEqual([]);
});

test("Add as a new one takes no value still in doubt: its question comes first", async () => {
  const save = await open([row("Alpha"), row("Bravo", ["size"])], { has: "Bravo" });
  await press("[data-scan-as=new]");
  await expect
    .poll(() => document.activeElement?.closest<HTMLElement>("[data-scan-ask]")?.dataset.scanAsk)
    .toBe("1-size");
  expect(names("").map(([, tick]) => tick)).toEqual(["ticked", "unticked"]);
  await press("[data-scan-ask='1-size'] [data-scan-answer='120']");
  await press("[data-scan-as=new]");
  await press("[data-scan-save]");
  await expect.poll(() => saved(save)).toContainEqual(["Bravo", "120"]);
});

import type { ScanRow } from "@caretook/data/domain";
import type { ReviewRow, ReviewRules } from "~/lib/scan/reviewRows";
import type { Read } from "./ReadOn";
import type { ReviewDay, ReviewSaved } from "./ScanReview";

import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { leaveRow, reviewRows } from "~/lib/scan/reviewRows";
import { realGuard } from "../../../test/holdTimers";
import { found } from "../../../test/found";
import { ReadOn } from "./ReadOn";
import { ScanReview } from "./ScanReview";

// A file's further pages, as a test has them read: none is read for real.
const further = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock("~/lib/paperwork/readPaper", async (original) => ({
  ...(await original<object>()),
  pagesHeld: () => 1,
  pagesLeft: () => ({ left: 1, beyond: 0 }),
  readFurther: () => Promise.resolve(() => {}),
  readPaper: () => Promise.resolve({ still: { text: { pages: 2, pagesRead: 2, lines: [], barcodes: [] } } }),
}));
vi.mock("~/lib/paperwork/sortPaper", () => ({ sortPages: () => Promise.resolve(further.rows) }));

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
    known,
    apart,
    later,
  }: {
    day?: ReviewDay<Key>;
    kept?: readonly ReviewRow<Key>[];
    /** What the group has under this name: a row of it would change its size. */
    has?: string;
    /** What the group has under this name, which no row would change. */
    known?: string;
    /** A row's color is asked by itself: its tick doesn't stand for it. */
    apart?: boolean;
    /** What the file says once its other page is read too. */
    later?: readonly Row[];
  } = {},
) => {
  const save =
    vi.fn<
      (rows: readonly ReviewRow<Key>[], left: number, all: unknown, day?: string) => Promise<ReviewSaved>
    >();
  save.mockResolvedValue({ ok: true });
  const review = (on?: Read<Key>) => (
    <ScanReview<Key>
      {...on?.walk}
      found={on?.found ?? rows}
      fields={[
        { key: "name", label: "Name" },
        { key: "size", label: "Size" },
        { key: "color", label: "Color" },
      ]}
      rules={{
        ...RULES,
        ...(has && { isHere: ({ name }) => (name === has ? "other" : false) }),
        ...(known && { isHere: ({ name }) => (name === known ? "other" : false) }),
        ...(apart && { apart: "color" }),
      }}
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
        ...(apart && {
          apart: {
            ask: "Is the color right?",
            label: "Color",
            yes: "Yes",
            printed: ({ source }) => source,
            all: (count) => `${count} are right`,
            right: "Said right",
            allRight: (count) => `${count} said right`,
            left: (count) => `${count} without`,
          },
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
      kept={on ? on.walk.kept : kept}
      save={save}
      onSaved={vi.fn()}
      onCancel={vi.fn()}
    />
  );
  further.rows = [...(later ?? [])];
  await render(
    later ? (
      <ReadOn<Key>
        kind="labResults"
        name="name"
        fit={(read) => read as readonly Row[]}
        found={rows}
        pages={{ pages: 2, read: 1 }}
        files={[new File(["p"], "two-pages.pdf")]}
      >
        {review}
      </ReadOn>
    ) : (
      review()
    ),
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
/** How many are to check, as said at the foot. */
const count = () =>
  parseInt(document.querySelector("[data-scan-need-look], [data-scan-leads]")?.textContent ?? "0");
const saved = (save: Awaited<ReturnType<typeof open>>) =>
  save.mock.calls[0]?.[0].map(({ values }) => [values.name, values.size]);

test("rows in doubt ask a question at a time; the last answer ticks the row and moves it to what is checked", async () => {
  const save = await open([row("Alpha"), row("Bravo", ["name", "size"]), row("Charlie", ["size"])]);
  // One card at a time, whatever waits behind it.
  expect(asks()).toEqual(["1-name"]);
  expect(count()).toBe(2);
  await press("[data-scan-ask='1-name'] [data-scan-answer='Bravo']");
  await expect.poll(asks).toEqual(["1-size"]);
  expect(names("[data-scan-part=checked]")).toEqual([]);
  // The button tapped is gone: the focus went on to the row's next question.
  await expect.poll(() => document.activeElement?.closest("[data-scan-ask]")).not.toBeNull();
  await press("[data-scan-ask='1-size'] [data-scan-answer='120']");
  await expect.poll(asks).toEqual(["2-size"]);
  expect(names("[data-scan-part=checked]")).toEqual([["Bravo", "ticked"]]);
  // One still open is left out, and told to the save.
  await press("[data-scan-save]");
  await expect
    .poll(() => saved(save))
    .toEqual([
      ["Alpha", "12"],
      ["Bravo", "120"],
    ]);
  expect(save.mock.calls[0]?.[1]).toBe(1);
});

test("a stopped, a past, a second row and one the group has whose tick a later page took off are asked about, and a yes ticks them", async () => {
  const rows = [
    row("Alpha"),
    row("Bravo", [], { doubt: "stopped" }),
    row("Charlie", [], { doubt: "past" }),
    row("Alpha"),
    row("Delta"),
  ];
  const kept = reviewRows(rows, RULES).map((one) => (one.id ? { ...one, again: true as const } : one));
  const save = await open(rows, { kept, known: "Delta" });
  expect(count()).toBe(4);
  for (const id of [1, 2, 3, 4]) {
    await expect.poll(asks).toEqual([`${id}-row`]);
    await press(`[data-scan-ask="${id}-row"] [data-scan-answer="yes"]`);
  }
  await expect.poll(asks).toEqual([]);
  await press("[data-scan-save]");
  await expect
    .poll(() => saved(save)?.map(([name]) => name))
    .toEqual(["Alpha", "Bravo", "Charlie", "Alpha", "Delta"]);
});

test("a row ticked though the group has its name asks again once a further page gives it another value, and a yes ticks it", async () => {
  const now = row("Delta", [], {
    source: "Delta 12 red as printed\nDelta 15",
    reading: { values: { name: "Delta", size: "15", color: "red" }, unsure: [] },
  });
  const save = await open([row("Alpha"), row("Delta")], { known: "Delta", later: [row("Alpha"), now] });
  await press("[data-scan-part=others] summary");
  await userEvent.click(page.getByRole("checkbox", { name: "Add Delta" }));
  expect(asks()).toEqual([]);
  await press("[data-paper-read-on]");
  await expect.poll(asks).toEqual(["1-row"]);
  await press('[data-scan-ask="1-row"] [data-scan-answer="yes"]');
  await expect.poll(asks).toEqual([]);
  await press("[data-scan-save]");
  await expect
    .poll(() => saved(save))
    .toEqual([
      ["Alpha", "12"],
      ["Delta", "15"],
    ]);
});

test("a row left out stays out through an edit beside it; its own tick asks it again", async () => {
  const why = { kind: "ask", lines: ["Bring this page"] } as const;
  await open([row("Bravo", ["size"]), row("Alpha", [], { doubt: "page", why })]);
  await press('[data-scan-list-answer="no"]');
  await press("[data-scan-leave-out]");
  await expect.poll(asks).toEqual([]);
  expect(count()).toBe(0);
  await userEvent.click(page.getByRole("button", { name: "Edit Name, Alpha" }));
  await press("[data-scan-done]");
  await expect
    .poll(() => names("[data-scan-part=checked]"))
    .toEqual([
      ["Bravo", "unticked"],
      ["Alpha", "ticked"],
    ]);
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
  expect(count()).toBe(0);
});

test("a row doubted as a whole, or in a value nothing asks about, asks whether to add it", async () => {
  const save = await open([
    row("Alpha", [], { doubt: "unsure" }),
    row("Bravo", ["color"]),
    row("Charlie", ["color"]),
  ]);
  expect(asks()).toEqual(["0-row"]);
  await press("[data-scan-ask='0-row'] [data-scan-answer=yes]");
  // What would be added is in sight.
  await expect
    .poll(() => document.querySelector("[data-scan-ask='1-row']")?.textContent)
    .toContain("Color: red");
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

test("with nothing to add yet the primary is the count, and goes to the question that shows", async () => {
  await open(["Alpha", "Bravo", "Charlie"].map((name) => row(name, ["size"])));
  const at = () => document.activeElement?.closest<HTMLElement>("[data-scan-ask]")?.dataset.scanAsk;
  for (const name of ["0-size", "1-size"]) {
    await press("[data-scan-leads]");
    await expect.poll(at).toBe(name);
    await press(`[data-scan-ask='${name}'] [data-scan-leave-out]`);
  }
  await expect.poll(asks).toEqual(["2-size"]);
});

test("words left in Other go with Save; a row they don't finish holds it, for its next question", async () => {
  const save = await open([row("Alpha"), row("Bravo", ["size", "color"]), row("Charlie", ["size"])]);
  await press("[data-scan-ask='1-size'] [data-scan-other]");
  await userEvent.keyboard("14");
  await press("[data-scan-save]");
  // It is taken, and Bravo still asks: nothing is saved without it unsaid.
  await expect.poll(asks).toEqual(["1-row"]);
  expect(save).not.toHaveBeenCalled();
  await press("[data-scan-leave-out]");
  await press("[data-scan-ask='2-size'] [data-scan-other]");
  await userEvent.keyboard("15");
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
  expect(names("[data-scan-part=to-check]")).toEqual([]);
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

/** The "Change" of the row, by its place on the page. */
const change = (id: number) =>
  document.querySelector<HTMLElement>(`[data-scan-line="${id}"] [data-scan-reopen]`);

test("an answered row says Change and opens at the value answered; left out, it asks again; one never asked says nothing", async () => {
  const save = await open([row("Alpha"), row("Bravo", ["name", "size"]), row("Charlie", ["size"])]);
  await press("[data-scan-ask='1-name'] [data-scan-answer='Bravo']");
  await press("[data-scan-ask='1-size'] [data-scan-answer='120']");
  await press("[data-scan-ask='2-size'] [data-scan-leave-out]");
  await expect.poll(asks).toEqual([]);
  expect([0, 1, 2].map((id) => !!change(id))).toEqual([false, true, true]);
  await userEvent.click(page.elementLocator(await found(() => change(1))));
  await expect.element(page.getByRole("textbox", { name: "Size" })).toHaveFocus();
  await userEvent.keyboard("13");
  await press("[data-scan-done]");
  await userEvent.click(page.elementLocator(await found(() => change(2))));
  await expect.poll(asks).toEqual(["2-size"]);
  await press("[data-scan-ask='2-size'] [data-scan-answer='12']");
  await press("[data-scan-save]");
  await expect
    .poll(() => saved(save))
    .toEqual([
      ["Alpha", "12"],
      ["Bravo", "13"],
      ["Charlie", "12"],
    ]);
});

test("an update's answered value, and directions said right, can be changed too", async () => {
  await open([row("Alpha"), row("Bravo", ["size"])], { has: "Bravo", apart: true });
  // A row read clearly but for its directions is a card of its own.
  await press("[data-scan-ask='0-color'] [data-scan-answer=yes]");
  await press("[data-scan-ask='1-size'] [data-scan-answer='120']");
  await userEvent.click(page.elementLocator(await found(() => change(1))));
  await expect.element(page.getByRole("textbox", { name: "Size" })).toHaveFocus();
  await press("[data-scan-done]");
  await userEvent.click(page.elementLocator(await found(() => change(0))));
  await expect.element(page.getByRole("textbox", { name: "Color" })).toHaveFocus();
});

test("a row that opened ticked and whose card nobody answered is left out, and told to the save", async () => {
  const save = await open([row("Alpha"), row("Bravo", ["color"], { doubt: "unsure" })], { apart: true });
  await press("[data-scan-ask='0-color'] [data-scan-answer=yes]");
  await press("[data-scan-save]");
  await expect.poll(() => saved(save)).toEqual([["Alpha", "12"]]);
  expect(save.mock.calls[0]?.[1]).toBe(1);
});

test("as a question gives way nothing in the review takes a tap for a moment; asked again, its focus is on the question", async () => {
  realGuard();
  await open([row("Alpha"), row("Bravo", ["name", "size"])]);
  const list = () => document.querySelector<HTMLElement>("[data-scan-part=ticked]")!;
  expect(getComputedStyle(list()).pointerEvents).toBe("auto");
  await press("[data-scan-leave-out]");
  await expect.poll(() => getComputedStyle(list()).pointerEvents).toBe("auto");
  (
    await found(() => document.querySelector<HTMLElement>("[data-scan-part=checked] [data-scan-reopen]"))
  ).click();
  await Promise.resolve();
  expect(getComputedStyle(list()).pointerEvents).toBe("none");
  await press("[data-scan-ask='1-name'] [data-scan-answer='Bravo']");
  await expect.poll(asks).toEqual(["1-size"]);
  await expect.poll(() => document.activeElement?.closest("[data-scan-ask]")).not.toBeNull();
  expect(document.activeElement?.matches("[data-scan-answer]")).toBe(false);
});

test("an update left out and ticked again under Checked says it will update, and is saved", async () => {
  const save = await open([row("Alpha"), row("Bravo")], { has: "Bravo" });
  await press("[data-scan-now] [data-scan-leave-out]");
  const line = () => document.querySelector("[data-scan-part=checked] [data-scan-row]");
  await expect.poll(() => line()?.querySelector("[data-scan-badge=left]")).not.toBeNull();
  await press("[data-scan-part=checked] [data-scan-row] input[type=checkbox]");
  await expect.poll(() => line()?.getAttribute("data-scan-row")).toBe("ticked");
  expect(line()?.querySelector("[data-scan-badge=left]")).toBeNull();
  await press("[data-scan-save]");
  await expect.poll(() => saved(save)?.map(([name]) => name)).toEqual(["Alpha", "Bravo"]);
});

test("rows an answer over the page ticks are saved only once their own card is answered", async () => {
  const held = { doubt: "page", why: { kind: "aside", lines: ["Bring this page"] } } as const;
  const save = await open([row("Alpha", [], held), row("Bravo", [], held)], { apart: true });
  await press("[data-scan-aside-none]");
  await press("[data-scan-ask='0-color'] [data-scan-answer=yes]");
  await expect.poll(asks).toEqual(["1-color"]);
  await press("[data-scan-save]");
  await expect.poll(() => saved(save)).toEqual([["Alpha", "12"]]);
  expect(save.mock.calls[0]?.[1]).toBe(1);
});

test("a value left in Other goes with Save though the row would ask one thing more", async () => {
  const save = await open([row("Alpha"), row("Bravo"), row("Charlie", ["size"])], { apart: true });
  await press("[data-scan-ask='2-size'] [data-scan-other]");
  await userEvent.fill(
    page.elementLocator(await found(() => document.querySelector<HTMLElement>("[data-scan-other-box]"))),
    "34",
  );
  await press("[data-scan-save]");
  await expect
    .poll(() => saved(save))
    .toEqual([
      ["Alpha", "12"],
      ["Bravo", "12"],
      ["Charlie", "34"],
    ]);
});

test("a value typed in a row's open box goes with Save though its card asks one thing more", async () => {
  // Its color is marked, so it is asked on a card of its own; the other two stand read clearly.
  const save = await open([row("Alpha"), row("Bravo"), row("Charlie", ["color"])], { apart: true });
  await press("[data-scan-now] [data-scan-value=size]");
  await userEvent.fill(page.getByRole("textbox", { name: "Size" }), "34");
  await press("[data-scan-save]");
  await expect.poll(() => saved(save)).toContainEqual(["Charlie", "34"]);
});

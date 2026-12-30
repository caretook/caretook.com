import type { ScanRow } from "@caretook/data/domain";
import type { ReviewRow, ReviewRules } from "~/lib/scan/reviewRows";
import type { ReviewCards } from "./ReviewCards";
import type { ReviewSaved } from "./ScanReview";

import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { found as wait } from "../../../test/found";
import { ScanReview } from "./ScanReview";

// The check drawn as cards, with made-up rows of two kinds: it knows no vital and no device. A row says its
// kind in a value of its own (`kind`), which no line shows; "" is a row not read yet, "?" one with no kind.

type Key = "kind" | "top" | "low" | "beat" | "level" | "unit";
const row = (values: Partial<Record<Key, string>>, unsure: Key[] = []): ScanRow<Key> => ({
  reading: { values, unsure },
  source: "",
});
const RULES: ReviewRules<Key> = { name: "kind", isHere: () => false, same: () => "" };
const FIELDS = [
  {
    key: "top" as const,
    label: "Top",
    input: "number" as const,
    shows: (v: Partial<Record<Key, string>>) => v.kind === "pair" || v.kind === "trio",
  },
  {
    key: "low" as const,
    label: "Low",
    input: "number" as const,
    shows: (v: Partial<Record<Key, string>>) => v.kind === "pair" || v.kind === "trio",
  },
  {
    // The one that can go unsaid.
    key: "beat" as const,
    label: "Beat",
    input: "number" as const,
    maxLength: 3,
    shows: (v: Partial<Record<Key, string>>) => v.kind === "trio",
  },
  {
    key: "level" as const,
    label: "Level",
    input: "number" as const,
    shows: (v: Partial<Record<Key, string>>) => v.kind === "one",
  },
  {
    key: "unit" as const,
    label: "Unit",
    options: [
      { value: "a", label: "Unit A" },
      { value: "b", label: "Unit B" },
    ],
    shows: (v: Partial<Record<Key, string>>) => v.kind === "weighed",
  },
];

// A made-up picture: a grey square drawn here, no photo of anything.
const PICTURE =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#888"/></svg>',
  );

const open = async (
  found: readonly ScanRow<Key>[],
  pictured = false,
  /** The values offered for a number, beside the one read. */
  offers: Partial<Record<Key, readonly string[]>> = {},
  kept?: readonly ReviewRow<Key>[],
  /** A card with its kind can be asked again which it is. */
  change?: true,
) => {
  const keep = vi.fn<(rows: readonly ReviewRow<Key>[]) => void>();
  const save = vi
    .fn<(rows: readonly ReviewRow<Key>[], left: number) => Promise<ReviewSaved>>()
    .mockResolvedValue({ ok: true });
  const onSaved = vi.fn();
  const onCancel = vi.fn();
  const submitted = vi.fn();
  const removed = new Set<number>();
  const another = vi.fn();
  const picked = vi.fn<(row: number, id: string) => void>();
  const cards: ReviewCards<Key> = {
    state: (one) => (!one.values.kind ? "reading" : one.values.kind === "?" ? "ask" : "read"),
    gone: (one) => removed.has(one.id),
    picture: () => (pictured ? { url: PICTURE, alt: "The made-up photo" } : null),
    when: (one) => `at ${one.id}`,
    line: ({ values }) => FIELDS.flatMap(({ key }) => values[key] ?? []).join(" · "),
    unit: (key) => (key === "level" ? "%" : undefined),
    questions: ({ values }) =>
      FIELDS.filter((one) => one.shows(values)).map(({ key, label, options }) => {
        if (options)
          return { key, ask: "A or B?", label, answers: options, only: true as const, needed: true as const };
        const answers = [...new Set([values[key] ?? "", ...(offers[key] ?? [])])].filter(Boolean);
        return {
          key,
          ask: `What is ${label}?`,
          label,
          answers: answers.map((value) => ({ value })),
          ...(!answers.length && { typed: true as const }),
          ...(key === "beat" ? { none: "It can go unsaid." } : { needed: true as const }),
        };
      }),
    refuse: (key, value, values) =>
      key !== "unit" && !/^\d+$/.test(value)
        ? "Whole numbers only."
        : key === "top" && (Number(value) < 50 || Number(value) > 250)
          ? "Top is 50 to 250."
          : key === "low" && Number(value) >= Number(values.top)
            ? "Low must be under Top."
            : null,
    ready: (values) =>
      values.kind === "pair" || values.kind === "trio"
        ? !!values.top && !!values.low
        : values.kind === "weighed"
          ? !!values.unit
          : !!values.level,
    ask: {
      label: "Which thing?",
      choices: [
        { id: "pair", label: "A pair" },
        { id: "one", label: "One thing" },
      ],
      onPick: picked,
      change,
    },
    remove: { label: (one) => `Remove ${one.id}`, onPress: (id) => void removed.add(id) },
    another: { label: "Take another", onPress: another },
    aside: "Today",
    reading: "Reading the numbers…",
  };
  const view = (rows: readonly ScanRow<Key>[]) => (
    // A place may hold the check inside a form of its own, as the vitals form does.
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submitted();
      }}
    >
      <ScanReview
        found={rows}
        fields={FIELDS}
        rules={RULES}
        words={{
          title: `${rows.length} things`,
          add: () => "Save",
          summary: ({ kind }) => (kind === "pair" ? "A pair" : "One"),
        }}
        cards={cards}
        kept={kept}
        keep={keep}
        save={save}
        onSaved={onSaved}
        onCancel={onCancel}
      />
    </form>
  );
  const screen = await render(view(found));
  return {
    submitted,
    save,
    onSaved,
    onCancel,
    another,
    picked,
    removed,
    keep,
    unmount: screen.unmount,
    again: (rows: readonly ScanRow<Key>[]) => screen.rerender(view(rows)),
  };
};
const button = (name: string | RegExp) => page.getByRole("button", { name });
/** A row's card, wherever it stands. */
const card = (id: number) => document.querySelector<HTMLElement>(`[data-scan-card-of="${id}"]`)!;
/** The cards as they stand. */
const order = () =>
  [...document.querySelectorAll<HTMLElement>("[data-scan-card]")].map((one) =>
    Number(one.dataset.scanCardOf),
  );
const ask = (at: number, key: Key) => card(at)?.querySelector<HTMLElement>(`[data-scan-ask="${at}-${key}"]`);
const answered = (at: number, key: Key) =>
  card(at)?.querySelector<HTMLElement>(`[data-scan-answered="${at}-${key}"]`);
/** A checked card in its line, and what brings it back. */
const line = (id: number) => document.querySelector<HTMLElement>(`[data-scan-card-line="${id}"]`);
const change = async (id: number) =>
  page.elementLocator((await wait(() => line(id))).querySelector("button")!).click();
/** The one question that shows. */
const now = () =>
  [...document.querySelectorAll<HTMLElement>("[data-scan-ask]")].map(({ dataset }) => dataset.scanAsk);
/** The box of a question's "Other". */
const otherBox = (at: number, key: Key) =>
  ask(at, key)?.querySelector<HTMLInputElement>("[data-scan-other-box]") ?? null;
const tapAnswer = (at: number, key: Key, value: string) =>
  page.elementLocator(ask(at, key)!.querySelector<HTMLElement>(`[data-scan-answer="${value}"]`)!).click();
const tapOther = (at: number, key: Key) =>
  page.elementLocator(ask(at, key)!.querySelector<HTMLElement>("[data-scan-other]")!).click();
const savedValues = (save: Awaited<ReturnType<typeof open>>["save"]) =>
  save.mock.calls[0]?.[0].map((one) => one.values);
const toCheck = () =>
  document.querySelector("[data-scan-to-check]")?.getAttribute("data-scan-to-check") ?? "0";
const box = (at: number, key: Key) => card(at).querySelector<HTMLInputElement>(`[data-scan-box="${key}"]`);

test("every card with its values is saved by the one Save, with no tick to make", async () => {
  const { save, onSaved } = await open([
    row({ kind: "pair", top: "120", low: "80" }),
    row({ kind: "one", level: "98" }),
  ]);
  expect(document.querySelectorAll("input[type=checkbox]")).toHaveLength(0);
  await expect.element(page.getByText("Today")).toBeVisible();
  expect(card(0).textContent).toContain("A pair");
  expect(card(1).textContent).toContain("98%");
  await button("Save").click();
  await expect.poll(() => onSaved.mock.calls.length).toBe(1);
  const [[rows]] = save.mock.calls as [[readonly ReviewRow<Key>[], number]];
  expect(rows.map((one) => one.values)).toEqual([
    { kind: "pair", top: "120", low: "80" },
    { kind: "one", level: "98" },
  ]);
});

test("a needed value not read is asked, its box open and unfocused; the primary goes to it, and typed it is the row's", async () => {
  const { save, submitted } = await open([row({ kind: "pair", top: "120" }, ["low"])]);
  expect(otherBox(0, "low")).not.toBeNull();
  expect(card(0).contains(document.activeElement)).toBe(false);
  // Nothing can be saved yet: the one primary is the way to the card.
  expect(document.querySelector("[data-scan-save]")?.hasAttribute("data-scan-leads")).toBe(true);
  await button("1 to check").click();
  await expect.poll(() => ask(0, "low")?.contains(document.activeElement)).toBe(true);
  // A value the row refuses is said under its box, is never the row's, and holds the primary and Take another.
  await userEvent.fill(await wait(() => otherBox(0, "low")), "130");
  await expect.poll(() => ask(0, "low")?.textContent).toContain("Low must be under Top.");
  await button("1 to check").click();
  await button("Take another").click();
  expect(save).not.toHaveBeenCalled();
  // Enter takes what the box holds and submits no form the check stands in (B-3972).
  await userEvent.fill(page.getByRole("textbox", { name: "Low" }), "80");
  await userEvent.keyboard("{Enter}");
  expect(submitted).not.toHaveBeenCalled();
  await expect.poll(() => line(0)?.textContent).toContain("80");
  await button("Save").click();
  await expect.poll(() => savedValues(save)).toEqual([{ kind: "pair", top: "120", low: "80" }]);
});

test("one card asks at a time: a tap answers, the next takes its place, and none is chosen before", async () => {
  const { save } = await open(
    [
      row({ kind: "pair", low: "80" }, ["top"]),
      row({ kind: "trio", top: "121", low: "79", beat: "64" }, ["beat"]),
    ],
    false,
    { top: ["128", "126"] },
  );
  const step = () => document.querySelector("[data-scan-at]")?.textContent;
  await expect.poll(toCheck).toBe("2");
  expect([now(), step(), order()]).toEqual([["0-top"], "1 of 2", [0]]);
  expect(box(0, "top")).toBeNull();
  expect(card(0).querySelector('[data-scan-value="low"]')?.textContent).toBe("80");
  // One that waits for the next card is still counted, and nothing can be saved before the first is whole.
  await tapAnswer(0, "top", "126");
  await expect.poll(() => [now(), step(), toCheck()]).toEqual([["1-beat"], "2 of 2", "1"]);
  expect(line(0)?.textContent).toContain("126");
  await expect.poll(() => ask(1, "beat")?.contains(document.activeElement)).toBe(true);
  // One read with a mark offers itself: a tap says it is right.
  await tapAnswer(1, "beat", "64");
  await expect.poll(toCheck).toBe("0");
  expect(document.querySelectorAll("[data-scan-card]")).toHaveLength(0);
  await button("Save").click();
  await expect
    .poll(() => savedValues(save))
    .toEqual([
      { kind: "pair", top: "126", low: "80" },
      { kind: "trio", top: "121", low: "79", beat: "64" },
    ]);
});

test("inside a card one question at a time: which of how many, a number that waits on no line, one answered on its own", async () => {
  await open([row({ kind: "trio", low: "80", beat: "64" }, ["top", "beat"])], false, { top: ["128"] });
  expect(now()).toEqual(["0-top"]);
  expect(ask(0, "top")?.textContent).toContain("1 of 2");
  expect(answered(0, "beat")).toBeNull();
  expect(card(0).textContent).not.toContain("64");
  await tapAnswer(0, "top", "128");
  await expect.poll(now).toEqual(["0-beat"]);
  expect(ask(0, "beat")?.textContent).toContain("2 of 2");
  expect(answered(0, "top")?.textContent).toContain("128");
  // The focus is on the question that took its place, never on an answer.
  expect(document.activeElement?.textContent).toContain("What is Beat?");
});

test("a card nobody finished is left out and counted; a number that can go unsaid is left out of its own", async () => {
  const { save } = await open([
    row({ kind: "trio", top: "120", low: "80", beat: "64" }, ["beat"]),
    row({ kind: "pair", top: "121", low: "79" }, ["top"]),
  ]);
  // The first is whole without it, so Save is there, with the way to what is to check beside it.
  await expect.element(button("2 to check")).toBeVisible();
  await button("Save").click();
  await expect.poll(() => savedValues(save)).toEqual([{ kind: "trio", top: "120", low: "80" }]);
  expect(save.mock.calls[0]?.[1]).toBe(1);
});

test("a number typed and not taken yet is saved with the rest, and one the row refuses holds Save, needed or not", async () => {
  const { save } = await open([row({ kind: "trio", top: "120", low: "80" })]);
  await userEvent.fill(await wait(() => otherBox(0, "beat")), "6x");
  await button("Save").click();
  await expect.poll(() => ask(0, "beat")?.textContent).toContain("Whole numbers only.");
  expect(save).not.toHaveBeenCalled();
  await userEvent.fill(await wait(() => otherBox(0, "beat")), "64");
  await button("Save").click();
  await expect.poll(() => savedValues(save)).toEqual([{ kind: "trio", top: "120", low: "80", beat: "64" }]);
});

test("a low number refused beside one top is judged again once the top is another", async () => {
  const { save } = await open([row({ kind: "pair", top: "121" }, ["low"])]);
  await userEvent.fill(await wait(() => otherBox(0, "low")), "130");
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => ask(0, "low")?.textContent).toContain("Low must be under Top.");
  await page.elementLocator(card(0).querySelector<HTMLElement>('[data-scan-value="top"]')!).click();
  await userEvent.keyboard("140");
  await expect.poll(() => ask(0, "low")?.textContent).not.toContain("Low must be under Top.");
  await button("1 to check").click();
  await button("Save").click();
  await expect.poll(() => savedValues(save)).toEqual([{ kind: "pair", top: "140", low: "130" }]);
});

test("a reopened answer that folds for another keeps nothing typed: Save writes what the card shows", async () => {
  const { save } = await open([row({ kind: "trio", top: "120", low: "80", beat: "64" }, ["top", "beat"])]);
  const reopen = async (key: Key) =>
    page.elementLocator((await wait(() => answered(0, key))).querySelector("button")!).click();
  await tapAnswer(0, "top", "120");
  await tapAnswer(0, "beat", "64");
  await change(0);
  // One the row refuses, folded by another line's tap: it holds Save no more.
  await reopen("top");
  await tapOther(0, "top");
  await userEvent.fill(await wait(() => otherBox(0, "top")), "9");
  await reopen("beat");
  await expect.poll(() => answered(0, "top")?.textContent).toContain("120");
  // One it would take, folded by another question's answer: never written unseen.
  await tapOther(0, "beat");
  await userEvent.fill(await wait(() => otherBox(0, "beat")), "7");
  await reopen("top");
  await tapAnswer(0, "top", "120");
  await expect.poll(() => answered(0, "beat")?.textContent).toContain("64");
  await button("Save").click();
  await expect.poll(() => savedValues(save)).toEqual([{ kind: "trio", top: "120", low: "80", beat: "64" }]);
});

test("a reopened number the row refuses holds Save, though the card's others were answered", async () => {
  const { save } = await open([row({ kind: "pair", top: "120", low: "80" }, ["top", "low"])]);
  await tapAnswer(0, "top", "120");
  await tapAnswer(0, "low", "80");
  await change(0);
  await page.elementLocator((await wait(() => answered(0, "top"))).querySelector("button")!).click();
  await tapOther(0, "top");
  await userEvent.fill(await wait(() => otherBox(0, "top")), "13");
  await button("Save").click();
  await expect.poll(() => ask(0, "top")?.textContent).toContain("Top is 50 to 250.");
  await expect.poll(() => ask(0, "top")?.contains(document.activeElement)).toBe(true);
  expect(save).not.toHaveBeenCalled();
  // Nor does it fold: what it holds would go unseen.
  await button("Done").click();
  expect(line(0)).toBeNull();
});

test("a sure number typed over and refused beside another stands once the other lets it", async () => {
  const { save } = await open([row({ kind: "pair", top: "121", low: "80" })]);
  const tap = (key: Key) =>
    page.elementLocator(card(0).querySelector<HTMLElement>(`[data-scan-value="${key}"]`)!).click();
  await tap("low");
  await userEvent.fill(page.getByRole("textbox", { name: "Low" }), "130");
  await expect.poll(() => card(0).querySelector('[data-scan-refused="low"]')).not.toBeNull();
  await expect.element(button("Save")).toBeDisabled();
  await tap("top");
  await userEvent.keyboard("140");
  await expect.poll(() => card(0).querySelector('[data-scan-refused="low"]')).toBeNull();
  await button("Save").click();
  await expect.poll(() => savedValues(save)).toEqual([{ kind: "pair", top: "140", low: "130" }]);
});

test("a removed card's refused value no longer holds Save off", async () => {
  const found = [row({ kind: "pair", top: "120" }, ["low"]), row({ kind: "one", level: "98" })];
  const { removed, again, save } = await open(found);
  await userEvent.fill(await wait(() => otherBox(0, "low")), "130");
  await button("Remove 0").click();
  await again([...found]);
  await button("Save").click();
  await expect.poll(() => savedValues(save)).toEqual([{ kind: "one", level: "98" }]);
  // Back by Undo, the card's box is new and empty.
  removed.delete(0);
  await again([...found]);
  await expect.poll(() => otherBox(0, "low")?.value).toBe("");
});

test("a tap on a value opens that one box, and what is typed there is the row's", async () => {
  const { save } = await open([row({ kind: "pair", top: "120", low: "80" })]);
  await page.elementLocator(card(0).querySelector<HTMLElement>('[data-scan-value="top"]')!).click();
  expect(box(0, "low")).toBeNull();
  await userEvent.fill(page.getByRole("textbox", { name: "Top" }), "125");
  await button("Save").click();
  await expect.poll(() => save.mock.calls.length).toBe(1);
  const [[rows]] = save.mock.calls as [[readonly ReviewRow<Key>[], number]];
  expect(rows[0]?.values.top).toBe("125");
});

test("a number is judged on leaving its box, never at each key on the way; Save waits meanwhile", async () => {
  await open([row({ kind: "pair", top: "120", low: "80" })]);
  await page.elementLocator(card(0).querySelector<HTMLElement>('[data-scan-value="top"]')!).click();
  // Its digits stand selected: the first key replaces them. "1" is no top number yet, and may still become one.
  await userEvent.keyboard("1");
  expect(box(0, "top")?.value).toBe("1");
  expect(card(0).querySelector('[data-scan-refused="top"]')).toBeNull();
  await expect.element(button("Save")).toBeDisabled();
  // Left as it stands, it is said, and its box stays open.
  await userEvent.keyboard("{Enter}");
  await expect
    .poll(() => card(0).querySelector('[data-scan-refused="top"]')?.textContent)
    .toBe("Top is 50 to 250.");
  expect(box(0, "top")).not.toBeNull();
  await expect.element(button("Save")).toBeDisabled();
});

test("a number refused on leaving its box and then put right is refused no more", async () => {
  const { save } = await open([row({ kind: "pair", top: "90", low: "70" })]);
  await page.elementLocator(card(0).querySelector<HTMLElement>('[data-scan-value="top"]')!).click();
  await userEvent.keyboard("1");
  await userEvent.tab();
  await expect.poll(() => card(0).querySelector('[data-scan-refused="top"]')).not.toBeNull();
  // Whole, it leaves its box by itself.
  await userEvent.fill(page.getByRole("textbox", { name: "Top" }), "120");
  await expect.poll(() => box(0, "top")).toBeNull();
  await button("Save").click();
  await expect.poll(() => savedValues(save)).toEqual([{ kind: "pair", top: "120", low: "70" }]);
});

test("a number no further digit could mend is said at once", async () => {
  await open([row({ kind: "pair", top: "120", low: "80" })]);
  await page.elementLocator(card(0).querySelector<HTMLElement>('[data-scan-value="top"]')!).click();
  // "25" may still be 250; "259" is over, and no digit after it brings it back.
  await userEvent.keyboard("25");
  expect(card(0).querySelector('[data-scan-refused="top"]')).toBeNull();
  await userEvent.keyboard("9");
  await expect.poll(() => card(0).querySelector('[data-scan-refused="top"]')).not.toBeNull();
});

test("a whole number that is full is taken and moves on to the card's next open box, and after the last the typing ends", async () => {
  const { save } = await open([row({ kind: "pair" }, ["top", "low"]), row({ kind: "one", level: "98" })]);
  otherBox(0, "top")!.focus();
  await userEvent.keyboard("12");
  // "12" may still be 120 to 129: it stays.
  expect(document.activeElement).toBe(otherBox(0, "top"));
  await userEvent.keyboard("8");
  await expect.poll(() => document.activeElement === otherBox(0, "low")).toBe(true);
  await userEvent.keyboard("82{Enter}");
  await button("Save").click();
  await expect
    .poll(() => savedValues(save))
    .toEqual([
      { kind: "pair", top: "128", low: "82" },
      { kind: "one", level: "98" },
    ]);
});

test("an answer opened again offers what was given and Other; Back leaves it as it stood", async () => {
  const { save } = await open([row({ kind: "pair", top: "120", low: "80" }, ["low"])], false, {
    low: ["86"],
  });
  await tapAnswer(0, "low", "86");
  // Its one question is asked again at once, with the photo and the rest of the card.
  await change(0);
  await tapOther(0, "low");
  await expect.poll(() => document.activeElement === otherBox(0, "low")).toBe(true);
  await button("Back").click();
  await button("Done").click();
  await expect.poll(() => line(0)?.textContent).toContain("86");
  expect(toCheck()).toBe("0");
  await button("Save").click();
  await expect.poll(() => savedValues(save)).toEqual([{ kind: "pair", top: "120", low: "86" }]);
});

test("a card still being read says so and holds Save off; its values come in while the check is open", async () => {
  const first = row({ kind: "pair", top: "120", low: "80" });
  const { again, save } = await open([first, row({})]);
  expect(card(1).dataset.scanCard).toBe("reading");
  expect(card(1).textContent).toContain("Reading the numbers…");
  await expect.element(button("Save")).toBeDisabled();
  // What the person typed meanwhile stays theirs when the other reading lands.
  await page.elementLocator(card(0).querySelector<HTMLElement>('[data-scan-value="top"]')!).click();
  await userEvent.fill(page.getByRole("textbox", { name: "Top" }), "122");
  await again([first, row({ kind: "one", level: "97" })]);
  await expect.poll(() => card(1).dataset.scanCard).toBe("read");
  await expect.element(button("Save")).toBeEnabled();
  await button("Save").click();
  await expect.poll(() => save.mock.calls.length).toBe(1);
  const [[rows]] = save.mock.calls as [[readonly ReviewRow<Key>[], number]];
  expect(rows.map((one) => one.values)).toEqual([
    { kind: "pair", top: "122", low: "80" },
    { kind: "one", level: "97" },
  ]);
});

test("a card with no kind asks which, a bin takes a card out, and Take another leaves the check as it stands", async () => {
  const found = [row({ kind: "?" }), row({ kind: "one", level: "98" })];
  const { picked, removed, another, again, save } = await open(found);
  expect(card(0).dataset.scanCard).toBe("ask");
  expect(toCheck()).toBe("1");
  await button("A pair").click();
  expect(picked).toHaveBeenCalledWith(0, "pair");
  await button("Remove 0").click();
  expect(removed.has(0)).toBe(true);
  await again([...found]);
  await expect.poll(() => document.querySelectorAll("[data-scan-card]").length).toBe(1);
  await button("Take another").click();
  expect(another).toHaveBeenCalledOnce();
  await button("Save").click();
  await expect.poll(() => save.mock.calls.length).toBe(1);
  const [[rows]] = save.mock.calls as [[readonly ReviewRow<Key>[], number]];
  expect(rows.map((one) => one.id)).toEqual([1]);
});

test("a choice among a few is asked with no Other, counted, and read clearly it stands answered", async () => {
  const { save } = await open([
    row({ kind: "weighed" }, ["unit"]),
    row({ kind: "weighed", unit: "a" }),
    row({ kind: "trio", top: "120", low: "80" }),
  ]);
  expect(toCheck()).toBe("2");
  expect(ask(0, "unit")?.querySelector("[data-scan-other]")).toBeNull();
  await tapAnswer(0, "unit", "b");
  await expect.poll(now).toEqual(["2-beat"]);
  // The one read clearly is changed the same way: its line opens the question.
  await page.elementLocator((await wait(() => answered(1, "unit"))).querySelector("button")!).click();
  await expect.poll(() => ask(1, "unit")).not.toBeNull();
  // While the Save is on its way the answers are off: one tapped then would not be the one written (B-3965).
  let land = (_: ReviewSaved) => {};
  save.mockImplementationOnce(() => new Promise<ReviewSaved>((done) => (land = done)));
  await button("Save").click();
  await expect
    .poll(() => savedValues(save))
    .toEqual([
      { kind: "weighed", unit: "b" },
      { kind: "weighed", unit: "a" },
      { kind: "trio", top: "120", low: "80" },
    ]);
  expect(otherBox(2, "beat")?.disabled).toBe(true);
  expect(ask(1, "unit")?.querySelector<HTMLButtonElement>("[data-scan-answer]")?.disabled).toBe(true);
  land({ ok: true });
});

test("an open question stands before the sure numbers; answered, each number has its own place", async () => {
  await open([row({ kind: "trio", top: "120", low: "80", beat: "64" }, ["beat"])]);
  const placed = () =>
    [
      ...card(0).querySelectorAll<HTMLElement>(
        "[data-scan-ask], [data-scan-answered], [data-scan-row-field]",
      ),
    ].map(
      ({ dataset }) => dataset.scanRowField ?? (dataset.scanAsk ?? dataset.scanAnswered)?.replace("0-", ""),
    );
  expect(placed()).toEqual(["beat", "top", "low"]);
  await tapAnswer(0, "beat", "64");
  await expect.poll(() => line(0)?.textContent).toContain("120 · 80 · 64");
  await change(0);
  await expect.poll(placed).toEqual(["beat", "top", "low"]);
  await button("Done").click();
  await expect.poll(() => line(0)).not.toBeNull();
});

test("one tap on a value is the fix's start: its box has the focus, its digits selected, so typing replaces them (B-4052)", async () => {
  const { save } = await open([row({ kind: "pair", top: "120", low: "80" })]);
  await page.elementLocator(card(0).querySelector<HTMLElement>('[data-scan-value="top"]')!).click();
  // No second tap: the box is the focused element at once, all of it selected.
  const top = box(0, "top")!;
  expect(document.activeElement).toBe(top);
  expect([top.selectionStart, top.selectionEnd]).toEqual([0, 3]);
  await userEvent.keyboard("125");
  expect(top.value).toBe("125");
  await button("Save").click();
  await expect.poll(() => save.mock.calls.length).toBe(1);
  const [[rows]] = save.mock.calls as [[readonly ReviewRow<Key>[], number]];
  expect(rows[0]?.values.top).toBe("125");
});

test("every card's photo is as wide as the card, and Change brings it back as large (B-4052)", async () => {
  await open(
    [row({ kind: "pair", top: "120", low: "80" }), row({ kind: "one", level: "97" }, ["level"])],
    true,
  );
  const picture = (at: number) => card(at).querySelector<HTMLImageElement>("[data-scan-card-picture]")!;
  const size = (at: number) => {
    const { width, height } = picture(at).getBoundingClientRect();
    return [Math.round(width), Math.round(height)];
  };
  await expect.poll(() => size(0)[1]).toBeGreaterThan(100);
  expect(size(0)[0]).toBeGreaterThan(card(0).getBoundingClientRect().width * 0.8);
  const before = size(1);
  expect(before).toEqual(size(0));
  // The question stands under it, the sure numbers under that.
  const question = await wait(() => ask(1, "level"));
  expect(question.getBoundingClientRect().top).toBeGreaterThanOrEqual(
    picture(1).getBoundingClientRect().bottom,
  );
  await tapAnswer(1, "level", "97");
  await change(1);
  await wait(() => ask(1, "level"));
  expect(size(1)).toEqual(before);
});

test("on a small phone with its keys up the photo and the box typed in are both in view", async () => {
  // An iPhone's page stays as tall, its keys over it: only the visual viewport says so.
  const OVER_KEYS = 308;
  await page.viewport(320, 568);
  const view = window.visualViewport ?? expect.fail("no visual viewport");
  const real = vi.spyOn(view, "height", "get");
  try {
    await open([row({ kind: "trio" }, ["top", "low", "beat"])], true);
    real.mockReturnValue(OVER_KEYS);
    view.dispatchEvent(new Event("resize"));
    for (const key of ["top", "low"] as const) {
      otherBox(0, key)!.focus();
      const list = document.querySelector("[data-scan-scroll]")!;
      const inside = (one: Element) => {
        const [at, room] = [one.getBoundingClientRect(), list.getBoundingClientRect()];
        return at.top >= room.top - 1 && at.bottom <= OVER_KEYS;
      };
      await expect
        .poll(() => [
          inside(card(0).querySelector("[data-scan-card-picture]")!),
          inside(otherBox(0, key)!),
          card(0).querySelector("[data-scan-card-picture]")!.getBoundingClientRect().bottom <=
            otherBox(0, key)!.getBoundingClientRect().top,
        ])
        .toEqual([true, true, true]);
      await userEvent.keyboard(key === "top" ? "128" : "80");
    }
  } finally {
    real.mockRestore();
    await page.viewport(420, 900);
  }
});

test("a card's photo opens over the whole screen on a tap, enlarges, and closes back to the check (B-4052)", async () => {
  await open([row({ kind: "pair", top: "120", low: "80" })], true);
  const full = () => document.querySelector<HTMLDialogElement>("[data-scan-photo-full]");
  expect(full()).toBeNull();
  // The sign that it enlarges is under the picture, clear of every digit in it.
  const sign = document.querySelector("[data-scan-card-enlarge-sign]")!.getBoundingClientRect();
  const picture = document.querySelector("[data-scan-card-picture]")!.getBoundingClientRect();
  expect(sign.top).toBeGreaterThanOrEqual(picture.bottom);
  await button("Enlarge the photo").click();
  await expect.poll(() => full()?.open).toBe(true);
  const whole = full();
  if (!whole) throw new Error("no photo over the screen");
  const shown = whole.getBoundingClientRect();
  expect([Math.round(shown.width), Math.round(shown.height)]).toEqual([
    window.innerWidth,
    window.innerHeight,
  ]);
  expect(whole.querySelector("img")?.alt).toBe("The made-up photo");
  // A double tap goes in, another out.
  const pad = whole.querySelector<HTMLElement>("div");
  if (!pad) throw new Error("no picture to pinch");
  await userEvent.dblClick(page.elementLocator(pad));
  await expect.poll(() => Number(full()?.dataset.scanPhotoFull)).toBeGreaterThan(1);
  // Two fingers spread: larger still, and never past the most.
  const finger = (type: string, id: number, x: number, y: number) =>
    pad.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, bubbles: true }));
  await userEvent.dblClick(page.elementLocator(pad));
  await expect.poll(() => Number(full()?.dataset.scanPhotoFull)).toBe(1);
  finger("pointerdown", 11, 100, 200);
  finger("pointerdown", 12, 140, 200);
  finger("pointermove", 12, 220, 200);
  await expect.poll(() => Number(full()?.dataset.scanPhotoFull)).toBe(3);
  finger("pointermove", 12, 4000, 200);
  await expect.poll(() => Number(full()?.dataset.scanPhotoFull)).toBe(6);
  finger("pointerup", 11, 100, 200);
  finger("pointerup", 12, 4000, 200);
  await button("Close the photo").click();
  await expect.poll(full).toBeNull();
  // The check is as it was: its card and its value.
  expect(card(0).querySelector('[data-scan-value="top"]')?.textContent).toBe("120");
});

const level = (level?: string, unsure: Key[] = []) => row({ kind: "one", ...(level && { level }) }, unsure);
const READING = row({});

test("a number typed for one question is still there after an earlier answer was changed, judged beside the new one", async () => {
  const { save } = await open([row({ kind: "pair", top: "120" }, ["top", "low"])]);
  await tapAnswer(0, "top", "120");
  await userEvent.fill(await wait(() => otherBox(0, "low")), "130");
  await expect.poll(() => ask(0, "low")?.textContent).toContain("Low must be under Top.");
  await page.elementLocator((await wait(() => answered(0, "top"))).querySelector("button")!).click();
  expect(now()).toEqual(["0-top"]);
  await tapOther(0, "top");
  await userEvent.fill(await wait(() => otherBox(0, "top")), "140");
  await expect.poll(() => otherBox(0, "low")?.value).toBe("130");
  expect(ask(0, "low")?.textContent).not.toContain("Low must be under Top.");
  await button("1 to check").click();
  await button("Save").click();
  await expect.poll(() => savedValues(save)).toEqual([{ kind: "pair", top: "140", low: "130" }]);
});

test("a card whose line holds a refused number stays up after its last answer, and nothing is saved in its place", async () => {
  const { save } = await open([row({ kind: "pair", top: "120" }, ["low"])]);
  await page.elementLocator(card(0).querySelector<HTMLElement>('[data-scan-value="top"]')!).click();
  await userEvent.keyboard("350");
  await expect.poll(() => card(0).querySelector('[data-scan-refused="top"]')).not.toBeNull();
  await userEvent.fill(await wait(() => otherBox(0, "low")), "80");
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => answered(0, "low")).not.toBeNull();
  expect([line(0), box(0, "top")?.value]).toEqual([null, "350"]);
  await expect.element(button("Save")).toBeDisabled();
  // On the way to another number stands one it would take: it is not done until the box is left.
  await userEvent.fill(page.getByRole("textbox", { name: "Top" }), "13");
  await userEvent.fill(page.getByRole("textbox", { name: "Top" }), "95");
  expect([line(0), box(0, "top")?.value]).toEqual([null, "95"]);
  await userEvent.keyboard("{Backspace}{Backspace}135");
  await userEvent.tab();
  await expect.poll(() => line(0)).not.toBeNull();
  await button("Save").click();
  await expect.poll(() => savedValues(save)).toEqual([{ kind: "pair", top: "135", low: "80" }]);
});

test("a refused number that waits behind an answer being changed is what the count goes back to", async () => {
  await open([row({ kind: "pair", top: "120" }, ["top", "low"])]);
  await tapAnswer(0, "top", "120");
  await userEvent.fill(await wait(() => otherBox(0, "low")), "130");
  await page.elementLocator((await wait(() => answered(0, "top"))).querySelector("button")!).click();
  expect(now()).toEqual(["0-top"]);
  await button("1 to check").click();
  await expect.poll(now).toEqual(["0-low"]);
  expect(ask(0, "low")?.textContent).toContain("Low must be under Top.");
});

test("a checked card that turned into another kind is asked to its end before the one that waited", async () => {
  const waits = level("92", ["level"]);
  const { again } = await open([level("91", ["level"]), waits]);
  const up = () => document.querySelector<HTMLElement>("[data-scan-part=to-check]")?.checkVisibility();
  await tapAnswer(0, "level", "91");
  await change(0);
  await again([row({ kind: "pair" }, ["top", "low"]), waits]);
  await expect.poll(() => ask(0, "top")).not.toBeNull();
  await button("2 to check").click();
  expect([up(), !!ask(0, "top")]).toEqual([false, true]);
  await userEvent.fill(await wait(() => otherBox(0, "top")), "120");
  await userEvent.keyboard("{Enter}");
  await userEvent.fill(await wait(() => otherBox(0, "low")), "80");
  await userEvent.keyboard("{Enter}");
  await expect.poll(up).toBe(true);
});

test("a checked card asked again stays up after its last answer while its line holds a refused number", async () => {
  const { again, save } = await open([level("91", ["level"])]);
  await tapAnswer(0, "level", "91");
  await change(0);
  await again([row({ kind: "pair", top: "120" }, ["low"])]);
  await expect.poll(() => ask(0, "low")).not.toBeNull();
  // The count takes back what "Change" opened: only what the card asks keeps it up.
  await button("1 to check").click();
  await page.elementLocator(card(0).querySelector<HTMLElement>('[data-scan-value="top"]')!).click();
  await userEvent.keyboard("350");
  await expect.poll(() => card(0).querySelector('[data-scan-refused="top"]')).not.toBeNull();
  await userEvent.fill(await wait(() => otherBox(0, "low")), "80");
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => answered(0, "low")).not.toBeNull();
  expect([line(0), box(0, "top")?.value]).toEqual([null, "350"]);
  await expect.element(button("Save")).toBeDisabled();
  await userEvent.fill(page.getByRole("textbox", { name: "Top" }), "135");
  await userEvent.tab();
  await expect.poll(() => line(0)).not.toBeNull();
  await button("Save").click();
  await expect.poll(() => savedValues(save)).toEqual([{ kind: "pair", top: "135", low: "80" }]);
});

test.each([
  ["asked for the first time", false],
  ["checked and asked again", true],
])("a card %s stays up until what was typed over an answer in it is taken", async (_which, again) => {
  const pair = row({ kind: "pair", top: "90" }, ["low"]);
  const screen = await open([again ? level("91", ["level"]) : pair]);
  if (again) {
    await tapAnswer(0, "level", "91");
    await change(0);
    await screen.again([pair]);
    await expect.poll(() => ask(0, "low")).not.toBeNull();
    await button("1 to check").click();
  }
  await page.elementLocator(card(0).querySelector<HTMLElement>('[data-scan-value="top"]')!).click();
  await userEvent.keyboard("1");
  await userEvent.fill(await wait(() => otherBox(0, "low")), "70");
  await userEvent.keyboard("{Enter}");
  await page.elementLocator((await wait(() => answered(0, "low"))).querySelector("button")!).click();
  await tapOther(0, "low");
  // Refused beside the old top, it fits the one put right after it.
  await userEvent.fill(await wait(() => otherBox(0, "low")), "95");
  await userEvent.fill(page.getByRole("textbox", { name: "Top" }), "120");
  await userEvent.tab();
  await expect.poll(() => box(0, "top")).toBeNull();
  expect([line(0), otherBox(0, "low")?.value]).toEqual([null, "95"]);
  await userEvent.click(await wait(() => otherBox(0, "low")));
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => line(0)).not.toBeNull();
  await button("Save").click();
  await expect.poll(() => savedValues(screen.save)).toEqual([{ kind: "pair", top: "120", low: "95" }]);
});

test("while a checked card is changed the one that asks is out of sight, and is back once it is folded", async () => {
  await open([level("91", ["level"]), level("92", ["level"])]);
  const up = () => document.querySelector<HTMLElement>("[data-scan-part=to-check]")?.checkVisibility();
  await tapAnswer(0, "level", "91");
  await expect.poll(now).toEqual(["1-level"]);
  await change(0);
  await expect.poll(up).toBe(false);
  await tapAnswer(0, "level", "91");
  await expect.poll(up).toBe(true);
  expect(line(0)).not.toBeNull();
});

test("a photo read at last with something to ask waits its turn: the card being answered stays", async () => {
  const asks = level("98", ["level"]);
  const { again } = await open([READING, asks]);
  expect(now()).toEqual(["1-level"]);
  await again([level("91", ["level"]), asks]);
  await expect.poll(toCheck).toBe("2");
  expect(now()).toEqual(["1-level"]);
  await tapAnswer(1, "level", "98");
  await expect.poll(now).toEqual(["0-level"]);
});

test("sure cards stand first; one read at last stands under the card, and what was checked is kept", async () => {
  const first = [level("91", ["level"]), READING, level("98")];
  const { again, keep, another, unmount } = await open(first);
  expect(order()).toEqual([2, 0, 1]);
  await tapAnswer(0, "level", "91");
  await expect.poll(() => line(0)).not.toBeNull();
  const read = [first[0]!, level("97"), first[2]!];
  await again(read);
  await expect.poll(() => card(1).dataset.scanCard).toBe("read");
  expect(order()).toEqual([2, 1]);
  await button("Take another").click();
  expect(another).toHaveBeenCalledOnce();
  const kept = keep.mock.lastCall![0];
  await unmount();
  const { save } = await open([...read, level("96")], false, {}, kept);
  expect(order()).toEqual([2, 1, 3]);
  // Its answer is kept with it.
  expect(line(0)?.textContent).toContain("91");
  await button("Save").click();
  // What is saved has the photos' order.
  await expect.poll(() => savedValues(save)?.map((one) => one.level)).toEqual(["91", "97", "98", "96"]);
});

test("a card's answer says it can be changed, and a tap asks it again; a number nobody asked about says nothing", async () => {
  await open([row({ kind: "pair", top: "120", low: "80" }, ["top"])]);
  await tapAnswer(0, "top", "120");
  await wait(() => line(0));
  expect(document.querySelectorAll("[data-scan-reopen]")).toHaveLength(1);
  await change(0);
  await expect.poll(() => ask(0, "top")).not.toBeNull();
});

test("a card with its kind can be asked again which it is: its numbers make way for the kinds, and what was typed goes with the old one", async () => {
  const pair = row({ kind: "pair", top: "120" }, ["low"]);
  const { picked, again, save } = await open([pair], false, {}, undefined, true);
  const kinds = () => button("Change: A pair");
  await kinds().click();
  expect(ask(0, "low")).toBeNull();
  // Pressed again, the numbers are back.
  await kinds().click();
  await expect.poll(() => ask(0, "low")).not.toBeNull();
  // A value the card refuses holds Save, until the card is another kind of thing.
  await userEvent.fill(await wait(() => otherBox(0, "low")), "130");
  await kinds().click();
  await button("One thing").click();
  expect(picked).toHaveBeenCalledExactlyOnceWith(0, "one");
  await again([row({ kind: "one", level: "98" })]);
  // The kind was what it asked: with its number read, it is checked.
  await expect.poll(() => line(0)?.textContent).toContain("98");
  await button("Save").click();
  await expect.poll(() => savedValues(save)).toEqual([{ kind: "one", level: "98" }]);
});

test("the primary with the kinds showing goes to the number still asked", async () => {
  const { save } = await open([row({ kind: "pair", top: "120" }, ["low"])], false, {}, undefined, true);
  await button("Change: A pair").click();
  await button("1 to check").click();
  await expect.poll(() => ask(0, "low")?.contains(document.activeElement)).toBe(true);
  expect(save).not.toHaveBeenCalled();
});

test("a check whose kind can't be changed offers no way to", async () => {
  await open([row({ kind: "one", level: "98" })]);
  await expect.element(button("Save")).toBeVisible();
  expect(button(/^Change/).elements()).toHaveLength(0);
});

test("one checked card stands open at a time: one with numbers left waits while another is changed", async () => {
  const [other, waits] = [level("92", ["level"]), level("93", ["level"])];
  const { again } = await open([level("91", ["level"]), other, waits]);
  await tapAnswer(0, "level", "91");
  await tapAnswer(1, "level", "92");
  await change(0);
  await again([row({ kind: "pair" }, ["top", "low"]), other, waits]);
  await expect.poll(() => ask(0, "top")).not.toBeNull();
  const shown = () => [0, 1, 2].filter((id) => card(id)?.checkVisibility());
  expect(shown()).toEqual([0]);
  await change(1);
  await expect.poll(shown).toEqual([1]);
  await tapAnswer(1, "level", "92");
  await expect.poll(shown).toEqual([0]);
});

test("a card's questions keep their count after one more photo", async () => {
  const rows = [row({ kind: "trio", low: "80", beat: "64" }, ["top", "beat"])];
  const first = await open(rows, false, { top: ["128"] });
  await tapAnswer(0, "top", "128");
  await expect.poll(now).toEqual(["0-beat"]);
  await button("Take another").click();
  const kept = first.keep.mock.lastCall?.[0];
  await first.unmount();
  await open(rows, false, { top: ["128"] }, kept);
  expect(ask(0, "beat")?.querySelector("[data-scan-ask-step]")?.textContent.match(/\d+/g)).toEqual([
    "2",
    "2",
  ]);
});

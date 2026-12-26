import type { ScanRow } from "@caretook/data/domain";
import type { ReviewRow, ReviewRules } from "~/lib/scan/reviewRows";
import type { ReviewCards } from "./ReviewCards";
import type { ReviewSaved } from "./ScanReview";

import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { ScanReview } from "./ScanReview";

// The check drawn as cards, with made-up rows of two kinds: it knows no vital and no device. A row says its
// kind in a value of its own (`kind`), which no line shows; "" is a row not read yet, "?" one with no kind.

type Key = "kind" | "top" | "low" | "level" | "unit";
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
    shows: (v: Partial<Record<Key, string>>) => v.kind === "pair",
  },
  {
    key: "low" as const,
    label: "Low",
    input: "number" as const,
    shows: (v: Partial<Record<Key, string>>) => v.kind === "pair",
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

const open = async (found: readonly ScanRow<Key>[]) => {
  const save = vi
    .fn<(rows: readonly ReviewRow<Key>[]) => Promise<ReviewSaved>>()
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
    picture: () => null,
    when: (one) => `at ${one.id}`,
    unit: (key) => (key === "level" ? "%" : undefined),
    why: (key) => `Not read: ${key}`,
    refuse: (key, value, values) =>
      key === "low" && Number(value) >= Number(values.top) ? "Low must be under Top." : null,
    ready: (values) =>
      values.kind === "pair"
        ? !!values.top && !!values.low
        : values.kind === "weighed"
          ? !!values.unit
          : !!values.level,
    ask: { label: "Which thing?", choices: [{ id: "pair", label: "A pair" }], onPick: picked },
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
        keep={() => {}}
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
    again: (rows: readonly ScanRow<Key>[]) => screen.rerender(view(rows)),
  };
};
const button = (name: string | RegExp) => page.getByRole("button", { name });
const card = (at: number) => document.querySelectorAll<HTMLElement>("[data-scan-card]")[at]!;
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
  const [[rows]] = save.mock.calls as [[readonly ReviewRow<Key>[]]];
  expect(rows.map((one) => one.values)).toEqual([
    { kind: "pair", top: "120", low: "80" },
    { kind: "one", level: "98" },
  ]);
});

test("a needed value not read stands as an empty box with its mark and reason, and Save waits for it", async () => {
  const { save, submitted } = await open([row({ kind: "pair", top: "120" }, ["low"])]);
  await expect.element(button("Save")).toBeDisabled();
  expect(card(0).querySelector('[data-scan-doubt="low"]')).not.toBeNull();
  expect(card(0).querySelector('[data-scan-why="low"]')?.textContent).toBe("Not read: low");
  // A value the row refuses is said under its box, is never the row's, and holds Save off.
  await userEvent.fill(page.getByRole("textbox", { name: "Low" }), "130");
  await expect
    .poll(() => card(0).querySelector('[data-scan-refused="low"]')?.textContent)
    .toBe("Low must be under Top.");
  await expect.element(button("Save")).toBeDisabled();
  // Nor is the check left for another photo meanwhile: the refused value lives only in its box.
  await expect.element(button("Take another")).toBeDisabled();
  await userEvent.fill(page.getByRole("textbox", { name: "Low" }), "80");
  // Enter ends the typing in the box and submits no form the check stands in (B-3972).
  await userEvent.keyboard("{Enter}");
  expect(submitted).not.toHaveBeenCalled();
  await expect.element(button("Save")).toBeEnabled();
  // Typed, it is no longer in doubt.
  expect(card(0).querySelector('[data-scan-doubt="low"]')).toBeNull();
  await button("Save").click();
  await expect.poll(() => save.mock.calls.length).toBe(1);
  const [[rows]] = save.mock.calls as [[readonly ReviewRow<Key>[]]];
  expect(rows[0]?.values).toEqual({ kind: "pair", top: "120", low: "80" });
});

test("a removed card's refused value no longer holds Save off", async () => {
  const found = [row({ kind: "pair", top: "120" }, ["low"]), row({ kind: "one", level: "98" })];
  const { removed, again, save } = await open(found);
  await userEvent.fill(page.getByRole("textbox", { name: "Low" }), "130");
  await expect.poll(() => card(0).querySelector('[data-scan-refused="low"]')).not.toBeNull();
  await button("Remove 0").click();
  await again([...found]);
  await button("Save").click();
  await expect.poll(() => save.mock.calls.length).toBe(1);
  // Back by Undo, the card's box is new and empty: it waits for its value, as any card does, not for the old one.
  removed.delete(0);
  await again([...found]);
  await userEvent.fill(page.getByRole("textbox", { name: "Low" }), "80");
  await expect.element(button("Save")).toBeEnabled();
});

test("a tap on a value opens that one box, and what is typed there is the row's", async () => {
  const { save } = await open([row({ kind: "pair", top: "120", low: "80" })]);
  await page.elementLocator(card(0).querySelector<HTMLElement>('[data-scan-value="top"]')!).click();
  expect(box(0, "low")).toBeNull();
  await userEvent.fill(page.getByRole("textbox", { name: "Top" }), "125");
  await button("Save").click();
  await expect.poll(() => save.mock.calls.length).toBe(1);
  const [[rows]] = save.mock.calls as [[readonly ReviewRow<Key>[]]];
  expect(rows[0]?.values.top).toBe("125");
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
  const [[rows]] = save.mock.calls as [[readonly ReviewRow<Key>[]]];
  expect(rows.map((one) => one.values)).toEqual([
    { kind: "pair", top: "122", low: "80" },
    { kind: "one", level: "97" },
  ]);
});

test("a card with no kind asks which, a bin takes a card out, and Take another leaves the check as it stands", async () => {
  const found = [row({ kind: "?" }), row({ kind: "one", level: "98" })];
  const { picked, removed, another, again, save } = await open(found);
  expect(card(0).dataset.scanCard).toBe("ask");
  await expect.element(button("Save")).toBeDisabled();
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
  const [[rows]] = save.mock.calls as [[readonly ReviewRow<Key>[]]];
  expect(rows.map((one) => one.id)).toEqual([1]);
});

test("a value that is a choice among a few is picked by a chip, and Save waits for it", async () => {
  const { save } = await open([row({ kind: "weighed" }, ["unit"])]);
  await expect.element(button("Save")).toBeDisabled();
  expect(card(0).querySelector('[data-scan-why="unit"]')).not.toBeNull();
  await button("Unit B").click();
  await expect.element(button("Unit B")).toHaveAttribute("aria-pressed", "true");
  // While the Save is on its way the chips are off: a unit tapped then would not be the one written (B-3965).
  let land = (_: ReviewSaved) => {};
  save.mockImplementationOnce(() => new Promise<ReviewSaved>((done) => (land = done)));
  await button("Save").click();
  await expect.poll(() => save.mock.calls.length).toBe(1);
  await expect.element(button("Unit A")).toBeDisabled();
  land({ ok: true });
  const [[rows]] = save.mock.calls as [[readonly ReviewRow<Key>[]]];
  expect(rows[0]?.values).toEqual({ kind: "weighed", unit: "b" });
});

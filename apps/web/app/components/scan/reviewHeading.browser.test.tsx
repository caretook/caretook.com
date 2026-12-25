import type { ScanRow } from "@caretook/data/domain";
import type { ReviewRow, ReviewRules } from "~/lib/scan/reviewRows";
import type { ReviewSaved } from "./ScanReview";

import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { found } from "../../../test/found";
import { ScanReview } from "./ScanReview";

// A heading the page prints over rows, asked about once in its own words on the review. Which lines are a
// heading to ask about is the rules' own tests' (`listSafety.test.ts`); the answers' are `asideRows.test.ts`.

type Key = "name" | "size";
const row = (name: string, more: Partial<ScanRow<Key>> = {}): ScanRow<Key> => ({
  reading: { values: { name, size: "small" }, unsure: [] },
  source: `${name} small as printed`,
  ...more,
});
const MIGRAINE = { doubt: "page", why: { kind: "heading", lines: ["MEDS FOR A MIGRAINE"] } } as const;
const TRIED = { doubt: "page", why: { kind: "heading", lines: ["TRIED AND FAILED"] } } as const;
const RULES: ReviewRules<Key> = { name: "name", isHere: () => false, same: ({ name }) => name ?? "" };
/** Each row's tick, in the page's order: a heading's rows stay under it, whatever is answered. */
const ticks = () =>
  [...document.querySelectorAll("[data-scan-review] [data-scan-row]")].map((one) =>
    one.getAttribute("data-scan-row"),
  );
const open = async (rows: readonly ScanRow<Key>[]) => {
  await page.viewport(360, 760);
  const save = vi.fn<(rows: readonly ReviewRow<Key>[]) => Promise<ReviewSaved>>();
  save.mockResolvedValue({ ok: true });
  await render(
    <ScanReview
      found={rows}
      fields={[
        { key: "name", label: "Name" },
        { key: "size", label: "Size" },
      ]}
      rules={RULES}
      words={{
        title: "What the page held",
        add: (count) => `Add ${count} things`,
        summary: ({ name, size }) => [name, size].filter(Boolean).join(", "),
      }}
      save={save}
      onSaved={vi.fn()}
      onCancel={vi.fn()}
    />,
  );
  return save;
};
/** The question of the heading at this place on the page, and its two chips. */
const question = async (at: number) => {
  const block = await found(() => document.querySelectorAll<HTMLElement>("[data-scan-heading]")[at] ?? null);
  const chip = (answer: "yes" | "no") =>
    block.querySelector<HTMLElement>(`[data-scan-heading-answer="${answer}"]`)!;
  return { block, yes: chip("yes"), no: chip("no") };
};
const LIST = [
  row("Alpha", MIGRAINE),
  row("Bravo", { doubt: "unsure", why: MIGRAINE.why }),
  row("Charlie", MIGRAINE),
  row("Delta", TRIED),
  row("Echo", TRIED),
];

test("a heading is asked about once, in its own words, over all its rows; neither chip is chosen and no row is ticked", async () => {
  await open(LIST);
  const first = await question(0);
  expect(document.querySelectorAll("[data-scan-heading]")).toHaveLength(2);
  expect(first.block.textContent).toContain("It says “MEDS FOR A MIGRAINE”. Are these still taken?");
  expect(first.block.dataset.scanHeading).toBe("asked");
  expect([first.yes, first.no].map((chip) => chip.getAttribute("aria-pressed"))).toEqual(["false", "false"]);
  expect([first.yes.textContent, first.no.textContent]).toEqual(["Yes, tick them", "No, leave them out"]);
  expect(ticks()).toEqual(["unticked", "unticked", "unticked", "unticked", "unticked"]);
  // Each question heads its own rows, a row with a doubt of its own too; no part's title stands over them.
  expect(
    [...document.querySelectorAll("[data-scan-headed]")].map(
      (part) => part.querySelectorAll("[data-scan-row]").length,
    ),
  ).toEqual([3, 2]);
  expect(document.querySelector("[data-scan-part]")).toBeNull();
  // No block for lines nothing read: the question shows them.
  expect(document.querySelector("[data-scan-held]")).toBeNull();
  // One a question, and the row with a doubt of its own.
  expect(document.querySelector("[data-scan-to-check]")?.getAttribute("data-scan-to-check")).toBe("3");
});

test("Yes ticks its heading's rows with nothing else against them, where they stand; Add saves them and no other heading's", async () => {
  const save = await open(LIST);
  const first = await question(0);
  await userEvent.click(first.yes);
  await expect.poll(ticks).toEqual(["ticked", "unticked", "ticked", "unticked", "unticked"]);
  expect(first.yes.getAttribute("aria-pressed")).toBe("true");
  expect(first.block.dataset.scanHeading).toBe("yes");
  // The other heading is unanswered still: its rows are not added.
  await userEvent.click(page.getByRole("button", { name: "Add 2 things" }));
  await expect
    .poll(() => save.mock.calls[0]?.[0].map((one) => one.values.name))
    .toEqual(["Alpha", "Charlie"]);
});

test("No leaves its rows unticked and muted, each still tickable alone, and nothing is added of them", async () => {
  const save = await open(LIST);
  const second = await question(1);
  await userEvent.click(second.no);
  await expect.poll(() => second.block.dataset.scanHeading).toBe("no");
  expect(second.no.getAttribute("aria-pressed")).toBe("true");
  expect(ticks()).toEqual(["unticked", "unticked", "unticked", "unticked", "unticked"]);
  expect(document.querySelectorAll("[data-scan-out]")).toHaveLength(2);
  // One of them is taken after all: the person's own tick, and the row is muted no more.
  await userEvent.click(page.getByRole("checkbox", { name: /^Add Echo/ }));
  await expect.poll(ticks).toEqual(["unticked", "unticked", "unticked", "unticked", "ticked"]);
  expect(document.querySelectorAll("[data-scan-out]")).toHaveLength(1);
  await userEvent.click(page.getByRole("button", { name: "Add 1 things" }));
  await expect.poll(() => save.mock.calls[0]?.[0].map((one) => one.values.name)).toEqual(["Echo"]);
});

test("an answer can be changed and taken back; a tick given by hand stays through each", async () => {
  await open(LIST);
  const first = await question(0);
  await userEvent.click(page.getByRole("checkbox", { name: /^Add Charlie/ }));
  await expect.poll(ticks).toEqual(["unticked", "unticked", "ticked", "unticked", "unticked"]);
  await userEvent.click(first.yes);
  await expect.poll(ticks).toEqual(["ticked", "unticked", "ticked", "unticked", "unticked"]);
  // A change of mind: the app's tick goes, the person's stays.
  await userEvent.click(first.no);
  await expect.poll(ticks).toEqual(["unticked", "unticked", "ticked", "unticked", "unticked"]);
  expect([first.yes, first.no].map((chip) => chip.getAttribute("aria-pressed"))).toEqual(["false", "true"]);
  // The pressed chip again takes the answer back: asked as at first.
  await userEvent.click(first.no);
  await expect.poll(() => first.block.dataset.scanHeading).toBe("asked");
  expect(ticks()).toEqual(["unticked", "unticked", "ticked", "unticked", "unticked"]);
  expect(document.querySelector("[data-scan-out]")).toBeNull();
});

test("with no answer, Add takes only what the person ticked by hand", async () => {
  const save = await open(LIST);
  await question(0);
  expect(page.getByRole("button", { name: "Add" }).element()).toBeDisabled();
  await userEvent.click(page.getByRole("checkbox", { name: /^Add Delta/ }));
  await userEvent.click(page.getByRole("button", { name: "Add 1 things" }));
  await expect.poll(() => save.mock.calls[0]?.[0].map((one) => one.values.name)).toEqual(["Delta"]);
});

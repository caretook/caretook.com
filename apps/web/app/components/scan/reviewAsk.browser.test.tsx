import type { ScanRow } from "@caretook/data/domain";
import type { ReviewRow, ReviewRules } from "~/lib/scan/reviewRows";
import type { ReviewSaved } from "./ScanReview";

import { expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { applyLanguage } from "~/lib/i18n/language";
import { found } from "../../../test/found";
import { ScanReview } from "./ScanReview";

// One question for a whole list on the review (the `listAsk` try): the lines nothing read, word for word, and
// whether any stops or changes a medication. Which lists are asked of is the rules' own tests' (listAsk.test.ts).

type Key = "name" | "size";
const LINES = ["Bring this page to every visit", "Keep  out of the sun"];
const row = (name: string, more: Partial<ScanRow<Key>> = {}): ScanRow<Key> => ({
  reading: { values: { name, size: "small" }, unsure: [] },
  source: `${name} small as printed`,
  ...more,
});
const ASK = { doubt: "page", why: { kind: "ask", lines: LINES } } as const;
const said = () => document.querySelector<HTMLElement>("[data-scan-list-ask]")?.dataset.scanListAsk;
const toCheck = () => document.querySelector<HTMLElement>("[data-scan-need-look]")?.dataset.scanNeedLook;
const RULES: ReviewRules<Key> = { name: "name", isHere: () => false, same: ({ name }) => name ?? "" };
/** Each row's tick, by the row's name: the review shows what is ticked first, so their order on screen moves. */
const ticks = () =>
  [...document.querySelectorAll("[data-scan-review] [data-scan-row]")]
    .map(
      (one) => [/[A-Z][a-z]+/.exec(one.textContent)?.[0] ?? "", one.getAttribute("data-scan-row")] as const,
    )
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, tick]) => tick);
const open = async (rows: readonly ScanRow<Key>[]) => {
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

const tap = async (mark: string) =>
  userEvent.click(await found(() => document.querySelector<HTMLElement>(`[${mark}]`)));

test("the lines are shown word for word and a No ticks the rows that waited on them; pressing it again takes it back", async () => {
  const save = await open([
    row("Alpha", ASK),
    row("Bravo", { doubt: "unsure", why: { kind: "ask", lines: LINES } }),
    row("Charlie", ASK),
  ]);
  const block = await found(() => document.querySelector<HTMLElement>("[data-scan-list-ask]"));
  expect([...block.querySelectorAll("li")].map((line) => line.textContent)).toEqual(LINES);
  expect(said()).toBe("asked");
  expect(ticks()).toEqual(["unticked", "unticked", "unticked"]);
  // Neither chip is chosen for the person.
  expect(document.querySelectorAll("[data-scan-list-answer][aria-pressed=true]")).toHaveLength(0);
  const open1 = Number(toCheck());

  await tap('data-scan-list-answer="no"');
  // The row with a doubt of its own still waits for its look.
  await expect.poll(ticks).toEqual(["ticked", "unticked", "ticked"]);
  expect(said()).toBe("no");
  // The question is counted no more at the foot.
  expect(Number(toCheck() ?? 0)).toBe(open1 - 1);
  // The lines stay in sight.
  expect([...block.querySelectorAll("li")].map((line) => line.textContent)).toEqual(LINES);

  await tap('data-scan-list-answer="no"');
  await expect.poll(ticks).toEqual(["unticked", "unticked", "unticked"]);
  expect(said()).toBe("asked");

  await tap('data-scan-list-answer="no"');
  await expect.poll(ticks).toEqual(["ticked", "unticked", "ticked"]);
  await userEvent.click(page.getByRole("button", { name: "Add 2 things" }));
  await expect
    .poll(() => save.mock.calls[0]?.[0].map((one) => one.values.name))
    .toEqual(["Alpha", "Charlie"]);
});

test("a No that leaves a row unticked titles what it ticked, and the part's own title stands over the row left", async () => {
  await open([
    row("Alpha", ASK),
    row("Bravo", ASK),
    row("Charlie", { doubt: "unsure", why: { kind: "ask", lines: LINES } }),
  ]);
  await found(() => document.querySelector<HTMLElement>("[data-scan-list-ask]"));
  const titles = () =>
    [...document.querySelectorAll<HTMLElement>("[data-scan-part-title]")].map(
      (one) => one.dataset.scanPartTitle,
    );
  expect(titles()).toEqual(["unticked"]);
  await tap('data-scan-list-answer="no"');
  await expect.poll(titles).toEqual(["ticked", "unticked"]);
  // The lower title is straight over the row still unticked, and no row moved.
  const lower = document.querySelector<HTMLElement>('li[data-scan-part-title="unticked"]')!;
  expect(lower.nextElementSibling?.getAttribute("data-scan-row")).toBe("unticked");
  expect(ticks()).toEqual(["ticked", "ticked", "unticked"]);
  // Taken back, one title over all again.
  await tap('data-scan-list-answer="no"');
  await expect.poll(titles).toEqual(["unticked"]);
});

test("one by one ticks nothing, and a tick given by hand stays through a change of mind", async () => {
  await open([row("Alpha", ASK), row("Bravo", ASK)]);
  await found(() => document.querySelector<HTMLElement>("[data-scan-list-ask]"));
  await tap('data-scan-list-answer="one"');
  await expect.poll(said).toBe("one");
  expect(ticks()).toEqual(["unticked", "unticked"]);
  // Each row its page holds is a look of its own now, as on any held page.
  expect(toCheck()).toBe("2");

  await userEvent.click(page.getByRole("checkbox", { name: /^Add Bravo/ }));
  await expect.poll(ticks).toEqual(["unticked", "ticked"]);
  await tap('data-scan-list-answer="no"');
  await expect.poll(ticks).toEqual(["ticked", "ticked"]);
  // Taking the No back unticks what it ticked, never the person's own.
  await tap('data-scan-list-answer="no"');
  await expect.poll(ticks).toEqual(["unticked", "ticked"]);
});

test("where the app sees a stop or a change itself nothing is asked: the line is marked and the rows wait", async () => {
  const held = { doubt: "page", why: { kind: "unread", lines: LINES, changes: [LINES[1]!] } } as const;
  await open([row("Alpha", held), row("Bravo", held)]);
  const block = await found(() => document.querySelector<HTMLElement>("[data-scan-list-ask=held]"));
  expect([...block.querySelectorAll("li")].map((line) => line.dataset.scanListLine)).toEqual(["", "marked"]);
  expect(document.querySelectorAll("[data-scan-list-answer]")).toHaveLength(0);
  // The same lines are not said twice in the old block.
  expect(document.querySelectorAll("[data-scan-held]")).toHaveLength(0);
  expect(ticks()).toEqual(["unticked", "unticked"]);
});

test("at a phone's width, in Spanish, the chips stand in the page and take a finger", async () => {
  await page.viewport(360, 760);
  await applyLanguage("es");
  onTestFinished(async () => {
    await applyLanguage("en");
  });
  await open([row("Alpha", ASK), row("Bravo", ASK)]);
  await found(() => document.querySelector<HTMLElement>("[data-scan-list-ask]"));
  for (const chip of document.querySelectorAll<HTMLElement>("[data-scan-list-answer]")) {
    const box = chip.getBoundingClientRect();
    expect(box.right).toBeLessThanOrEqual(360);
    expect(box.left).toBeGreaterThanOrEqual(0);
  }
});

import type { ScanRow } from "@caretook/data/domain";
import type { ReviewRow, ReviewRules } from "~/lib/scan/reviewRows";
import type { ReviewSaved } from "./ScanReview";

import { expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { applyLanguage } from "~/lib/i18n/language";
import { found } from "../../../test/found";
import { ScanReview } from "./ScanReview";

// A page's aside on the review: lines no row took, shown once and word for word, and the one tap that says they
// change nothing. Which lines are an aside is the rules' own tests' (packages/data/src/domain/scan).

type Key = "name" | "size";
const LINES = ["Bring this page to every visit", "Keep  out of the sun"];
const row = (name: string, more: Partial<ScanRow<Key>> = {}): ScanRow<Key> => ({
  reading: { values: { name, size: "small" }, unsure: [] },
  source: `${name} small as printed`,
  ...more,
});
const ASIDE = { doubt: "page", why: { kind: "aside", lines: LINES } } as const;
const RULES: ReviewRules<Key> = { name: "name", isHere: () => false, same: ({ name }) => name ?? "" };
const ticks = () =>
  [...document.querySelectorAll("[data-scan-review] [data-scan-row]")].map((one) =>
    one.getAttribute("data-scan-row"),
  );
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

test("an aside is shown once, as printed, and no row of its page is ticked until the person says it changes none", async () => {
  const save = await open([
    row("Alpha", ASIDE),
    row("Bravo", { doubt: "stopped" }),
    row("Charlie", ASIDE),
    row("Delta", { doubt: "unsure" }),
  ]);
  const aside = await found(() => document.querySelector<HTMLElement>("[data-scan-aside]"));
  expect(document.querySelectorAll("[data-scan-aside]")).toHaveLength(1);
  // Word for word: each line whole, its own spaces kept.
  expect([...aside.querySelectorAll("li")].map((line) => line.textContent)).toEqual(LINES);
  expect(ticks()).toEqual(["unticked", "unticked", "unticked", "unticked"]);

  const asked = aside.getBoundingClientRect();
  await userEvent.click(page.getByRole("button", { name: "Doesn't change these medications" }));
  // The rows with nothing else against them tick; the stopped one and the one in doubt wait as before.
  await expect.poll(ticks).toEqual(["ticked", "unticked", "ticked", "unticked"]);
  // The lines stay in sight where they were, and no row moved under the finger.
  expect(aside.dataset.scanAside).toBe("waved");
  expect([...aside.querySelectorAll("li")].map((line) => line.textContent)).toEqual(LINES);
  expect(aside.getBoundingClientRect().height).toBe(asked.height);

  // Undo asks again, and unticks only what the tap ticked: a row ticked by hand since stays.
  await userEvent.click(page.getByRole("checkbox", { name: /^Add Bravo/ }));
  await userEvent.click(page.getByRole("button", { name: "Undo" }));
  await expect.poll(ticks).toEqual(["unticked", "ticked", "unticked", "unticked"]);
  expect(aside.dataset.scanAside).toBe("asked");
  await userEvent.click(page.getByRole("checkbox", { name: /^Add Bravo/ }));
  await userEvent.click(page.getByRole("button", { name: "Doesn't change these medications" }));
  await expect.poll(ticks).toEqual(["ticked", "unticked", "ticked", "unticked"]);

  await userEvent.click(page.getByRole("button", { name: "Add 2 things" }));
  await expect
    .poll(() => save.mock.calls[0]?.[0].map((one) => one.values.name))
    .toEqual(["Alpha", "Charlie"]);
});

test("at a phone's width, in Spanish too, the block is as tall after the tap as before it", async () => {
  await page.viewport(360, 760);
  await applyLanguage("es");
  onTestFinished(async () => {
    await applyLanguage("en");
  });
  await open([row("Alpha", ASIDE), row("Bravo", ASIDE)]);
  const aside = await found(() => document.querySelector<HTMLElement>("[data-scan-aside]"));
  const asked = aside.getBoundingClientRect().height;
  await userEvent.click(page.getByRole("button", { name: "No cambia estos medicamentos" }));
  await expect.poll(() => aside.dataset.scanAside).toBe("waved");
  expect(aside.getBoundingClientRect().height).toBe(asked);
  // Undo takes a finger as the button it stands for did.
  const undo = await found(() => document.querySelector<HTMLElement>("[data-scan-aside-undo]"));
  expect(undo.getBoundingClientRect().height).toBeGreaterThanOrEqual(40);
});

test("lines that say a state, and lines nothing read, are shown over the rows with no tap to wave them off", async () => {
  await open([
    row("Alpha", { doubt: "page", why: { kind: "state", lines: ["Stopped in March"] } }),
    row("Bravo", { doubt: "page", why: { kind: "state", lines: ["Stopped in March"] } }),
    row("Charlie", {
      doubt: "page",
      why: { kind: "unread", lines: ["The little white ones", "he gave  up"] },
    }),
  ]);
  await expect.poll(ticks).toEqual(["unticked", "unticked", "unticked"]);
  const held = (kind: string) =>
    found(() => document.querySelector<HTMLElement>(`[data-scan-held="${kind}"]`));
  const state = await held("state");
  // Once, though two rows carry it, and word for word.
  expect([...state.querySelectorAll("li")].map((line) => line.textContent)).toEqual(["Stopped in March"]);
  expect(state.textContent).toContain("This line may say a medicine was stopped or changed.");
  const unread = await held("unread");
  expect([...unread.querySelectorAll("li")].map((line) => line.textContent)).toEqual([
    "The little white ones",
    "he gave  up",
  ]);
  expect(unread.textContent).toContain("These lines weren't read");
  // Nothing waves them off: the person ticks what is right.
  expect(document.querySelector("[data-scan-aside]")).toBeNull();
  expect(state.querySelector("button")).toBeNull();
  expect(unread.querySelector("button")).toBeNull();
});

test("a page with nothing unread shows no block over its rows", async () => {
  await open([row("Alpha"), row("Bravo")]);
  await expect.poll(ticks).toEqual(["ticked", "ticked"]);
  expect(document.querySelector("[data-scan-aside], [data-scan-held]")).toBeNull();
});

import type { ScanRow } from "@caretook/data/domain";
import type { ReviewRow, ReviewRules } from "~/lib/scan/reviewRows";
import type { ReviewSaved } from "./ScanReview";

import { describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { ScanReview } from "./ScanReview";

// The review with made-up rows of two fields: it knows no medication and no contact.

type Key = "name" | "size";
const row = (name: string | null, size: string, more: Partial<ScanRow<Key>> = {}): ScanRow<Key> => ({
  reading: { values: { ...(name && { name }), size }, unsure: [] },
  source: `${name ?? "???"} ${size} as printed`,
  ...more,
});
const FOUND = [
  row("Alpha", "small"),
  row("Bravo", "large"),
  row("Charlie", "small", { doubt: "stopped" }),
  row("Delta", "small"),
  row(null, "large"),
  row("Echo", "small", { doubt: "unsure" }),
];
const RULES: ReviewRules<Key> = {
  name: "name",
  isHere: ({ name }) => (name === "Delta" ? "here" : false),
  same: ({ name }) => name ?? "",
};

const open = async (
  save = vi.fn<(rows: readonly ReviewRow<Key>[]) => Promise<ReviewSaved>>(),
  unread?: readonly string[],
) => {
  save.mockResolvedValue({ ok: true });
  const onSaved = vi.fn();
  const onCancel = vi.fn();
  await render(
    <ScanReview
      found={FOUND}
      unread={unread}
      fields={[
        { key: "name", label: "Name", maxLength: 10 },
        { key: "size", label: "Size" },
      ]}
      rules={RULES}
      words={{
        title: "What the page held",
        add: (count) => `Add ${count} things`,
        summary: ({ name, size }) => [name, size].filter(Boolean).join(", "),
        picks: () => ({ said: "Read as Foxtrott", label: "Names", names: ["Foxtrot"] }),
      }}
      accept={(key, value) => (key === "name" ? value.slice(0, 10) : value)}
      save={save}
      onSaved={onSaved}
      onCancel={onCancel}
    />,
  );
  return { save, onSaved, onCancel };
};
const rows = () => [...document.querySelectorAll("[data-scan-row]")];
const marks = () =>
  rows().map((one) => [
    one.getAttribute("data-scan-row"),
    ...[...one.querySelectorAll("[data-scan-badge]")].map((badge) => badge.getAttribute("data-scan-badge")),
  ]);
const saveButton = () => document.querySelector<HTMLButtonElement>("[data-scan-save]");

describe("the review of a scanned page", () => {
  test("shows over the rows the printed lines no row took, and nothing where every line was taken", async () => {
    const lines = () => [...document.querySelectorAll("[data-scan-unread] li")].map((one) => one.textContent);
    await open();
    expect(document.querySelector("[data-scan-unread]")).toBeNull();
    document.body.replaceChildren();
    await open(undefined, ["Take 1 tablet daily", "Item: Echo 5 mg"]);
    expect(lines()).toEqual(["Take 1 tablet daily", "Item: Echo 5 mg"]);
  });

  test("ticks the sure rows, says why the others aren't, and shows each one's printed line", async () => {
    await open();
    expect(marks()).toEqual([
      ["ticked"],
      ["ticked"],
      ["unticked", "stopped"],
      ["unticked", "here"],
      ["unticked", "noName"],
      ["unticked", "check"],
    ]);
    const sources = rows().map((one) => one.querySelector("[data-scan-source]")?.textContent ?? "");
    expect(sources.map((said, i) => said.includes(FOUND[i]?.source ?? "?"))).not.toContain(false);
    // A row with no name can't be ticked; the others can, by hand.
    await expect.element(page.getByRole("checkbox").nth(4)).toBeDisabled();
    expect(saveButton()?.textContent).toContain("2");
    await page.getByRole("checkbox", { name: "Charlie, small" }).click();
    await expect.poll(() => saveButton()?.textContent).toContain("3");
  });

  test("saves a row as fixed in place, a picked name included, and only the ticked ones", async () => {
    const { save, onSaved } = await open();
    await page.getByRole("button", { name: "Edit Bravo, large" }).click();
    await page.getByRole("textbox", { name: "Name" }).fill("Bravo the second of its name");
    await page.getByRole("textbox", { name: "Size" }).fill("medium");
    await userEvent.tab();
    await page.getByRole("button", { name: "Edit large" }).click();
    await page.getByRole("button", { name: "Foxtrot" }).click();
    // Named now, with nothing else against it: setting it right ticks it.
    await expect.poll(() => marks()[4]).toEqual(["ticked"]);
    saveButton()?.click();
    await expect.poll(() => onSaved.mock.calls).toEqual([[3]]);
    expect(save.mock.calls[0]?.[0].map((one) => one.values)).toEqual([
      { name: "Alpha", size: "small" },
      { name: "Bravo the", size: "medium" },
      { name: "Foxtrot", size: "large" },
    ]);
  });

  test("keeps every row when the save is refused, and says why on the row at fault", async () => {
    const save = vi.fn<(rows: readonly ReviewRow<Key>[]) => Promise<ReviewSaved>>();
    const { onSaved } = await open(save);
    save.mockResolvedValue({ failed: "That one can't be added.", row: 1 });
    saveButton()?.click();
    await expect
      .poll(() => rows()[1]?.querySelector('[role="alert"]')?.textContent)
      .toBe("That one can't be added.");
    expect(onSaved).not.toHaveBeenCalled();
    expect(marks().slice(0, 2)).toEqual([["ticked"], ["ticked"]]);
  });

  test("Escape leaves nothing while a save is on its way", async () => {
    const save = vi.fn<(rows: readonly ReviewRow<Key>[]) => Promise<ReviewSaved>>();
    const { onSaved, onCancel } = await open(save);
    let done: (saved: ReviewSaved) => void = () => {};
    save.mockReturnValue(new Promise((resolve) => (done = resolve)));
    saveButton()?.click();
    await expect.poll(() => save.mock.calls.length).toBe(1);
    await userEvent.keyboard("{Escape}");
    expect(onCancel).not.toHaveBeenCalled();
    done({ ok: true });
    await expect.poll(() => onSaved.mock.calls.length).toBe(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  test("Cancel leaves at once when nothing was touched, and asks first when something was", async () => {
    const { onCancel } = await open();
    await page.getByRole("checkbox", { name: "Alpha, small" }).click();
    await page.getByRole("button", { name: "Cancel" }).click();
    expect(onCancel).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Leave" }).click();
    expect(onCancel).toHaveBeenCalledOnce();
  });
});

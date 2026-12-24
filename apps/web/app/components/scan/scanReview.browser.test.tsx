import type { ScanRow } from "@caretook/data/domain";
import type { ReviewRow, ReviewRules } from "~/lib/scan/reviewRows";
import type { ReviewSaved } from "./ScanReview";

import { describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { reviewRows, tickRows } from "~/lib/scan/reviewRows";
import { found } from "../../../test/found";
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
  found: readonly ScanRow<Key>[] = FOUND,
  longSize = false,
  kept?: readonly ReviewRow<Key>[],
) => {
  save.mockResolvedValue({ ok: true });
  const onSaved = vi.fn();
  const onCancel = vi.fn();
  await render(
    <ScanReview
      found={found}
      fields={[
        { key: "name", label: "Name", maxLength: 10 },
        { key: "size", label: "Size", long: longSize },
      ]}
      rules={RULES}
      words={{
        title: "What the page held",
        add: (count) => `Add ${count} things`,
        summary: ({ name, size }) => [name, size].filter(Boolean).join(", "),
        picks: () => ({ said: "Read as Foxtrott", label: "Names", names: ["Foxtrot"] }),
      }}
      accept={(key, value) => (key === "name" ? value.slice(0, 10) : value)}
      kept={kept}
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
/** One row, to look in: two rows can hold the same value, and a row with no name has its name's box open. */
const inRow = (at: number) => page.elementLocator(rows()[at] as HTMLElement);
const saveButton = () => document.querySelector<HTMLButtonElement>("[data-scan-save]");

describe("the review of a scanned page", () => {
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
    await page.getByRole("checkbox", { name: "Add Charlie, small" }).click();
    await expect.poll(() => saveButton()?.textContent).toContain("3");
  });

  test("saves a row as fixed in place, a picked name included, and only the ticked ones", async () => {
    const { save, onSaved } = await open();
    // One tap on a value, type, leave: no row to open first.
    await inRow(1).getByRole("button", { name: "Edit Name, Bravo" }).click();
    await expect.element(inRow(1).getByRole("textbox", { name: "Name" })).toHaveFocus();
    await inRow(1).getByRole("textbox", { name: "Name" }).fill("Bravo the second of its name");
    await inRow(1).getByRole("button", { name: "Edit Size, large" }).click();
    await inRow(1).getByRole("textbox", { name: "Size" }).fill("medium");
    await userEvent.keyboard("{Enter}");
    await expect.element(inRow(1).getByRole("button", { name: "Edit Size, medium" })).toBeVisible();
    // A row with no name has its name's box open already, the names to pick under it.
    await expect
      .element(inRow(4).getByRole("textbox", { name: "Name" }))
      .toHaveAttribute("placeholder", "Name");
    // Part of a name typed, then a pick tapped: the pick is the name, and the tap isn't lost to the box closing.
    await inRow(4).getByRole("textbox", { name: "Name" }).fill("Fox");
    await page
      .elementLocator(rows()[4] as HTMLElement)
      .getByRole("button", { name: "Foxtrot" })
      .click();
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
    await page.getByRole("checkbox", { name: "Add Alpha, small" }).click();
    await page.getByRole("button", { name: "Cancel" }).click();
    expect(onCancel).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Leave" }).click();
    expect(onCancel).toHaveBeenCalledOnce();
  });

  test("Cancel asks first when the only change is still in an open box", async () => {
    const { onCancel } = await open();
    await inRow(0).getByRole("button", { name: "Edit Size, small" }).click();
    await inRow(0).getByRole("textbox", { name: "Size" }).fill("tiny");
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect.element(page.getByRole("button", { name: "Leave" })).toBeVisible();
    expect(onCancel).not.toHaveBeenCalled();
  });

  test("a tap on a name edits it and ticks nothing, and Escape puts it back without leaving the review", async () => {
    const { onCancel } = await open();
    await inRow(2).getByRole("button", { name: "Edit Name, Charlie" }).click();
    await inRow(2).getByRole("textbox", { name: "Name" }).fill("Charles");
    await userEvent.keyboard("{Escape}");
    await expect.element(inRow(2).getByRole("button", { name: "Edit Name, Charlie" })).toBeVisible();
    expect(onCancel).not.toHaveBeenCalled();
    expect(marks()[2]).toEqual(["unticked", "stopped"]);
    // Nothing was changed, so Cancel has nothing to ask about.
    await page.getByRole("button", { name: "Cancel" }).click();
    expect(onCancel).toHaveBeenCalledOnce();
  });

  test("a tap under an open box lands where it was aimed: the box closes only once the press is over", async () => {
    const save = vi.fn<(rows: readonly ReviewRow<Key>[]) => Promise<ReviewSaved>>();
    await open(save, FOUND, true);
    // A tall box, which is a line again once left: what is under it would move up by a line.
    await inRow(0).getByRole("button", { name: "Edit Size, small" }).click();
    await inRow(0).getByRole("textbox", { name: "Size" }).fill("tiny");
    await inRow(1).getByRole("button", { name: "Edit Name, Bravo" }).click();
    await expect.element(inRow(1).getByRole("textbox", { name: "Name" })).toHaveFocus();
    await expect.element(inRow(0).getByRole("button", { name: "Edit Size, tiny" })).toBeVisible();
    // Save with a box still open keeps what it holds.
    await inRow(1).getByRole("textbox", { name: "Name" }).fill("Bravado");
    saveButton()?.click();
    await expect
      .poll(() => save.mock.calls[0]?.[0].map((one) => one.values))
      .toEqual([
        { name: "Alpha", size: "tiny" },
        { name: "Bravado", size: "large" },
      ]);
  });

  test("a finger's tap under an open box lands too: the box is left only after the finger has lifted", async () => {
    await open(undefined, FOUND, true);
    await inRow(0).getByRole("button", { name: "Edit Size, small" }).click();
    const box = await found(() => rows()[0]?.querySelector("textarea"));
    await page.elementLocator(box).fill("tiny");
    const under = await found(() => rows()[1]);
    const before = under.getBoundingClientRect().top;
    // A touch screen's order: the pointer goes down and up, and only then the box is left and the click comes.
    const aimed = await found(() => under.querySelector<HTMLElement>('[data-scan-value="name"]'));
    aimed.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "touch" }));
    aimed.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerType: "touch" }));
    box.blur();
    // React has had its turn: nothing has moved under the finger, though the box was left.
    await Promise.resolve();
    expect([under.getBoundingClientRect().top, box.isConnected]).toEqual([before, true]);
    aimed.click();
    const name = await found(() => under.querySelector<HTMLInputElement>("input:not([type=checkbox])"));
    await expect.element(page.elementLocator(name)).toHaveFocus();
    await expect.element(inRow(0).getByRole("button", { name: "Edit Size, tiny" })).toBeVisible();
    // A press that makes no click settles by itself after a moment.
    await userEvent.keyboard("{Escape}");
    await inRow(0).getByRole("button", { name: "Edit Size, tiny" }).click();
    const again = await found(() => rows()[0]?.querySelector("textarea"));
    aimed.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "touch" }));
    again.blur();
    expect(again.isConnected).toBe(true);
    await expect.poll(() => again.isConnected).toBe(false);
  });

  test("a value the page didn't give is offered by its own name, and only on a row that lacks one", async () => {
    const save = vi.fn<(rows: readonly ReviewRow<Key>[]) => Promise<ReviewSaved>>();
    await open(save, [
      row("Alpha", "small"),
      { reading: { values: { name: "Golf" }, unsure: [] }, source: "Golf" },
    ]);
    expect(rows().map((one) => !!one.querySelector("[data-scan-add='size']"))).toEqual([false, true]);
    // Pressed, the empty box stands in the button's place, with the cursor; left empty, the button is back.
    await inRow(1).getByRole("button", { name: "Add Size" }).click();
    await expect.element(inRow(1).getByRole("textbox", { name: "Size" })).toHaveFocus();
    expect(rows()[1]?.querySelector("[data-scan-add]")).toBeNull();
    await userEvent.tab();
    await expect.element(inRow(1).getByRole("button", { name: "Add Size" })).toBeVisible();
    await inRow(1).getByRole("button", { name: "Add Size" }).click();
    await inRow(1).getByRole("textbox", { name: "Size" }).fill("huge");
    await userEvent.tab();
    // Filled and left, it is a value like the others, and the row has nothing left to add.
    await expect.element(inRow(1).getByRole("button", { name: "Edit Size, huge" })).toBeVisible();
    expect(rows()[1]?.querySelector("[data-scan-add]")).toBeNull();
    saveButton()?.click();
    await expect
      .poll(() => save.mock.calls[0]?.[0].map((one) => one.values))
      .toEqual([
        { name: "Alpha", size: "small" },
        { name: "Golf", size: "huge" },
      ]);
  });

  test("Tick all, under the rows that open unticked with nothing against them, ticks those, never a row in doubt, and is undone in one tap", async () => {
    const names = ["Golf", "Hotel", "India", "Juliett", "Kilo", "Lima"];
    const page6 = [
      ...names.map((name) => row(name, "small")),
      row("Charlie", "small", { doubt: "stopped" }),
      row("Delta", "small"),
    ];
    // As an earlier look left them: the six unticked by hand.
    const left = tickRows(
      reviewRows(page6, RULES),
      names.map((_, id) => id),
      false,
    );
    const { save } = await open(undefined, page6, false, left);
    const states = () =>
      [...document.querySelectorAll("[data-scan-row]")].map((one) => one.getAttribute("data-scan-row"));
    const all = await found(() => document.querySelector<HTMLElement>("[data-scan-tick-all]"));
    // At the foot of the rows it takes, over the rows in doubt; and not the primary.
    const list = [...(all.closest("ul")?.children ?? [])];
    expect(list.findIndex((one) => one.contains(all))).toBe(names.length);
    expect(all.className).not.toContain("btn-primary");
    await userEvent.click(page.elementLocator(all));
    await expect.poll(states).toEqual([...names.map(() => "ticked"), "unticked", "unticked"]);
    await expect.element(page.getByRole("button", { name: "Add 6 things" })).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Untick all" }));
    await expect.poll(states).toEqual(names.map(() => "unticked").concat(["unticked", "unticked"]));
    await userEvent.click(
      page.elementLocator(
        await found(() => document.querySelector<HTMLElement>('[data-scan-tick-all="on"]')),
      ),
    );
    await userEvent.click(page.getByRole("button", { name: "Add 6 things" }));
    await expect.poll(() => save.mock.calls[0]?.[0].map((one) => one.values.name)).toEqual(names);
  });

  test("with fewer than five rows to tick, or rows that opened ticked, there is no Tick all", async () => {
    const four = ["Golf", "Hotel", "India", "Juliett"].map((name) => row(name, "small"));
    await open(undefined, four, false, tickRows(reviewRows(four, RULES), [0, 1, 2, 3], false));
    await found(() => document.querySelector("[data-scan-row]"));
    expect(document.querySelector("[data-scan-tick-all]")).toBeNull();
  });

  test("what opens ticked stands first under its heading, what opens unticked under its own, and an answered row stays where it is", async () => {
    await open();
    const parts = () =>
      [...document.querySelectorAll("[data-scan-part]")].map((one) => [
        one.getAttribute("data-scan-part"),
        (one.matches("h3") ? one : one.querySelector("h3"))?.textContent,
      ]);
    await expect.poll(parts).toEqual([
      ["ticked", "Ticked to add (2)"],
      ["unticked", "Not ticked: look closer (4)"],
    ]);
    const names = () =>
      rows().map(
        (one) => /(\S+) \w+ as printed/.exec(one.querySelector("[data-scan-source]")?.textContent ?? "")?.[1],
      );
    expect(names()).toEqual(["Alpha", "Bravo", "Charlie", "Delta", "???", "Echo"]);
    // Unticked by hand, a row stays under the first heading; the heading counts what is ticked.
    await userEvent.click(page.getByRole("checkbox", { name: "Add Alpha, small" }));
    await expect.poll(() => parts()[0]?.[1]).toBe("Ticked to add (1)");
    expect(names()).toEqual(["Alpha", "Bravo", "Charlie", "Delta", "???", "Echo"]);
  });

  test("one of several checks says which, skips on with its edits kept, and opens with them again", async () => {
    const kept: ReviewRow<Key>[][] = [];
    const onSkip = vi.fn();
    const props = {
      found: FOUND,
      fields: [
        { key: "name" as const, label: "Name" },
        { key: "size" as const, label: "Size" },
      ],
      rules: RULES,
      words: {
        title: "What the page held",
        add: (count: number) => `Add ${count} things`,
        summary: ({ name }: Partial<Record<Key, string>>) => name ?? "",
      },
      step: { at: 1, of: 3 },
      keep: (rows: readonly ReviewRow<Key>[]) => kept.push([...rows]),
      save: vi.fn<() => Promise<ReviewSaved>>(),
      onSaved: vi.fn(),
      onSkip,
      onCancel: vi.fn(),
    };
    const screen = await render(<ScanReview {...props} />);
    expect(document.querySelector("[data-scan-step]")?.textContent).toBe("1 of 3");
    await userEvent.click(page.getByRole("checkbox", { name: "Add Alpha" }));
    await userEvent.click(page.getByRole("button", { name: "Skip" }));
    expect(onSkip).toHaveBeenCalledOnce();
    expect(kept[0]?.[0]).toMatchObject({ ticked: false, unticked: true });
    // Cancel keeps too, and asks nothing: nothing is lost.
    await userEvent.click(page.getByRole("button", { name: "Cancel" }));
    expect(props.onCancel).toHaveBeenCalledOnce();
    expect(document.querySelector("dialog.modal[open]")).toBeNull();
    await screen.unmount();
    await render(<ScanReview {...props} kept={kept[0]} />);
    // Unticked at the last look, it opens under the rows to look closer at.
    await expect
      .poll(() =>
        rows()
          .find((one) => one.closest("[data-scan-part='unticked']") && one.textContent.includes("Alpha"))
          ?.getAttribute("data-scan-row"),
      )
      .toBe("unticked");
  });

  test("a second missing value opened keeps the first's box and its words: the cursor never jumps back", async () => {
    type Wide = Key | "note";
    const save = vi.fn<(rows: readonly ReviewRow<Wide>[]) => Promise<ReviewSaved>>();
    save.mockResolvedValue({ ok: true });
    await render(
      <ScanReview<Wide>
        found={[{ reading: { values: { name: "Alpha" }, unsure: [] }, source: "Alpha as printed" }]}
        fields={[
          { key: "name", label: "Name" },
          { key: "size", label: "Size" },
          { key: "note", label: "Note" },
        ]}
        rules={{ name: "name", isHere: () => false, same: ({ name }) => name ?? "" }}
        words={{
          title: "What the page held",
          add: (count) => `Add ${count} things`,
          summary: ({ name }) => name ?? "",
        }}
        save={save}
        onSaved={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    await userEvent.click(page.getByRole("button", { name: "Add Size" }));
    await userEvent.keyboard("small");
    // The other missing value is still offered by name; its tap opens it beside the first.
    await userEvent.click(page.getByRole("button", { name: "Add Note" }));
    await expect.element(page.getByRole("textbox", { name: "Note" })).toHaveFocus();
    await userEvent.keyboard("kept dry");
    await userEvent.click(page.getByRole("button", { name: "Add 1 things" }));
    await expect
      .poll(() => save.mock.calls[0]?.[0][0]?.values)
      .toEqual({ name: "Alpha", size: "small", note: "kept dry" });
  });

  test("a choice opened by a tap stays open through the arrow keys, and Enter keeps the one reached", async () => {
    const save = vi.fn<(rows: readonly ReviewRow<Key>[]) => Promise<ReviewSaved>>();
    save.mockResolvedValue({ ok: true });
    await render(
      <ScanReview<Key>
        found={[row("Alpha", "small")]}
        fields={[
          { key: "name", label: "Name" },
          {
            key: "size",
            label: "Size",
            options: ["small", "medium", "large"].map((value) => ({ value, label: value.toUpperCase() })),
          },
        ]}
        rules={RULES}
        words={{
          title: "What the page held",
          add: (count) => `Add ${count} things`,
          summary: ({ name }) => name ?? "",
        }}
        save={save}
        onSaved={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    await userEvent.click(page.getByRole("button", { name: "Edit Size, SMALL" }));
    const choice = await found(() => document.querySelector<HTMLSelectElement>("[data-scan-row] select"));
    // An arrow key's change, as a browser that changes a closed choice by key gives it (macOS opens the menu).
    const arrow = (to: string) => {
      const now = document.querySelector<HTMLSelectElement>("[data-scan-row] select")!;
      now.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
      now.value = to;
      now.dispatchEvent(new Event("change", { bubbles: true }));
    };
    arrow("medium");
    await expect.element(page.getByRole("combobox", { name: "Size" })).toHaveValue("medium");
    arrow("large");
    await expect.element(page.getByRole("combobox", { name: "Size" })).toHaveValue("large");
    expect(choice.isConnected).toBe(true);
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByRole("button", { name: "Edit Size, LARGE" })).toBeVisible();
  });
});

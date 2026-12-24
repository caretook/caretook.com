import type { ScanRow } from "@caretook/data/domain";
import type { ReviewRow, ReviewRules } from "~/lib/scan/reviewRows";
import type { ReviewSaved } from "./ScanReview";

import { describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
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

  test("a row's fields with no value open together, and only a row that has one offers it", async () => {
    const save = vi.fn<(rows: readonly ReviewRow<Key>[]) => Promise<ReviewSaved>>();
    await open(save, [
      row("Alpha", "small"),
      { reading: { values: { name: "Golf" }, unsure: [] }, source: "Golf" },
    ]);
    expect(rows().map((one) => !!one.querySelector("[data-scan-add-detail]"))).toEqual([false, true]);
    // Pressed, the empty box stands in the button's place, with the cursor; left empty, the button is back.
    await inRow(1).getByRole("button", { name: "Add a detail" }).click();
    await expect.element(inRow(1).getByRole("textbox", { name: "Size" })).toHaveFocus();
    expect(rows()[1]?.querySelector("[data-scan-add-detail]")).toBeNull();
    await userEvent.tab();
    await expect.element(inRow(1).getByRole("button", { name: "Add a detail" })).toBeVisible();
    await inRow(1).getByRole("button", { name: "Add a detail" }).click();
    await inRow(1).getByRole("textbox", { name: "Size" }).fill("huge");
    await userEvent.tab();
    // Filled and left, it is a value like the others, and the row has nothing left to add.
    await expect.element(inRow(1).getByRole("button", { name: "Edit Size, huge" })).toBeVisible();
    expect(rows()[1]?.querySelector("[data-scan-add-detail]")).toBeNull();
    saveButton()?.click();
    await expect
      .poll(() => save.mock.calls[0]?.[0].map((one) => one.values))
      .toEqual([
        { name: "Alpha", size: "small" },
        { name: "Golf", size: "huge" },
      ]);
  });

  test("Tick all, under the last row, ticks every row with nothing against it, says what it leaves, and is undone in one tap", async () => {
    const names = ["Golf", "Hotel", "India", "Juliett", "Kilo", "Lima"];
    const { save } = await open(undefined, [
      ...names.map((name) => row(name, "small")),
      row("Charlie", "small", { doubt: "stopped" }),
      row("Delta", "small"),
    ]);
    const states = () =>
      [...document.querySelectorAll("[data-scan-row]")].map((one) => one.getAttribute("data-scan-row"));
    // A page whose rows open ticked has nothing to tick: no button.
    expect(document.querySelector("[data-scan-tick-all]")).toBeNull();
    for (const name of names)
      await userEvent.click(page.getByRole("checkbox", { name: `Add ${name}, small` }));
    const all = await found(() => document.querySelector<HTMLElement>("[data-scan-tick-all]"));
    // The last thing in the list's scroll, and not the primary.
    expect(all.closest("ul")?.lastElementChild?.contains(all)).toBe(true);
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

  test("Tick all with a box still open keeps what the box holds first: a row left with no name, or made a second of another, isn't ticked", async () => {
    const names = ["Golf", "Hotel", "India", "Juliett", "Kilo", "Lima"];
    const { save } = await open(
      undefined,
      names.map((name) => row(name, "small")),
    );
    const states = () => rows().map((one) => one.getAttribute("data-scan-row"));
    for (const name of names)
      await userEvent.click(page.getByRole("checkbox", { name: `Add ${name}, small` }));
    // The name is emptied and the box not left: the button was drawn while the row still had its name.
    await inRow(0).getByRole("button", { name: "Edit Name, Golf" }).click();
    await inRow(0).getByRole("textbox", { name: "Name" }).fill("");
    await userEvent.click(
      page.elementLocator(
        await found(() => document.querySelector<HTMLElement>('[data-scan-tick-all="on"]')),
      ),
    );
    await expect.poll(states).toEqual(["unticked", ...names.slice(1).map(() => "ticked")]);
    // The same for a row whose open box makes it the second of another.
    await userEvent.click(page.getByRole("button", { name: "Untick all" }));
    await expect.poll(states).toEqual(names.map(() => "unticked"));
    await inRow(0).getByRole("textbox", { name: "Name" }).fill("Golf");
    await inRow(1).getByRole("button", { name: "Edit Name, Hotel" }).click();
    await inRow(1).getByRole("textbox", { name: "Name" }).fill("Golf");
    await userEvent.click(
      page.elementLocator(
        await found(() => document.querySelector<HTMLElement>('[data-scan-tick-all="on"]')),
      ),
    );
    await expect.poll(states).toEqual(["ticked", "unticked", ...names.slice(2).map(() => "ticked")]);
    await userEvent.click(page.getByRole("button", { name: "Add 5 things" }));
    await expect
      .poll(() => save.mock.calls[0]?.[0].map((one) => one.values.name))
      .toEqual(["Golf", ...names.slice(2)]);
  });

  test("with fewer than five rows to tick there is no Tick all", async () => {
    await open(
      undefined,
      ["Golf", "Hotel", "India", "Juliett"].map((name) => row(name, "small")),
    );
    for (const name of ["Golf", "Hotel", "India", "Juliett"])
      await userEvent.click(page.getByRole("checkbox", { name: `Add ${name}, small` }));
    expect(document.querySelector("[data-scan-tick-all]")).toBeNull();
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
    await expect.poll(() => rows()[0]?.getAttribute("data-scan-row")).toBe("unticked");
  });

  test("under Add a detail, words typed in a second box stay there: the cursor never jumps back to the first", async () => {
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
    await userEvent.click(page.getByRole("button", { name: "Add a detail" }));
    await userEvent.keyboard("small");
    await userEvent.click(page.getByRole("textbox", { name: "Note" }));
    await userEvent.keyboard("kept dry");
    await userEvent.click(page.getByRole("button", { name: "Add 1 things" }));
    await expect
      .poll(() => save.mock.calls[0]?.[0][0]?.values)
      .toEqual({ name: "Alpha", size: "small", note: "kept dry" });
  });
});

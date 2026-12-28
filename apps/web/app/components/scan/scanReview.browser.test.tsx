import type { ScanRow } from "@caretook/data/domain";
import type { ReviewRow, ReviewRules } from "~/lib/scan/reviewRows";
import type { ReviewDay, ReviewOne, ReviewSaved } from "./ScanReview";

import { scan as scanText } from "@caretook/data/i18n";
import { describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { reviewRows, settleAll, tickRows } from "~/lib/scan/reviewRows";
import { postedDay, typeDay } from "../../../test/dayField";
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
  save = vi.fn<
    (rows: readonly ReviewRow<Key>[], left?: number, all?: unknown, day?: string) => Promise<ReviewSaved>
  >(),
  found: readonly ScanRow<Key>[] = FOUND,
  longSize = false,
  kept?: readonly ReviewRow<Key>[],
  day?: ReviewDay<Key>,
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
        warn: ({ name }) => (name === "Zulu" ? "Zulu is on the made-up list" : null),
      }}
      accept={(key, value) => (key === "name" ? value.slice(0, 10) : value)}
      kept={kept}
      day={day}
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
    // What was printed shows at rest only under "look closer": a ticked row keeps it for the tap that opens it.
    const sources = rows().map((one) => one.querySelector("[data-scan-source]")?.textContent ?? null);
    expect(sources.slice(0, 2)).toEqual([null, null]);
    expect(sources.slice(2).map((said, i) => !!said?.includes(FOUND[i + 2]?.source ?? "?"))).not.toContain(
      false,
    );
    // A row with no name can't be ticked; the others can, by hand.
    await expect.element(page.getByRole("checkbox").nth(4)).toBeDisabled();
    expect(saveButton()?.textContent).toContain("2");
    await page.getByRole("checkbox", { name: "Add Charlie, small" }).click();
    await expect.poll(() => saveButton()?.textContent).toContain("3");
  });

  test("one tap opens the whole row as boxes, Enter walks them, and Done closes it; a picked name is saved, and only the ticked rows", async () => {
    const { save, onSaved } = await open();
    // One tap on a value: the row is open, the cursor in that box with its words selected, the page's line over it.
    await inRow(1).getByRole("button", { name: "Edit Name, Bravo" }).click();
    await expect.element(inRow(1).getByRole("textbox", { name: "Name" })).toHaveFocus();
    expect(rows()[1]?.querySelector("[data-scan-source]")?.textContent).toContain("Bravo large as printed");
    await userEvent.keyboard("Bravo the second of its name");
    // Enter goes on to the next box, and in the last one is Done.
    await userEvent.keyboard("{Enter}");
    await expect.element(inRow(1).getByRole("textbox", { name: "Size" })).toHaveFocus();
    await userEvent.keyboard("medium{Enter}");
    await expect.element(inRow(1).getByRole("button", { name: "Edit Size, medium" })).toBeVisible();
    expect(marks()[1]).toEqual(["ticked", "checked"]);
    // Among the ticked rows nothing opens by itself.
    expect(document.querySelector("[data-scan-open]")).toBeNull();
    // A row with no name says so where the name would be; opened, the names to pick stand under its box.
    await inRow(4).getByRole("button", { name: "Add Name" }).click();
    await expect.element(inRow(4).getByRole("textbox", { name: "Name" })).toHaveFocus();
    await userEvent.keyboard("Fox");
    await inRow(4).getByRole("button", { name: "Foxtrot" }).click();
    await inRow(4).getByRole("button", { name: "Done" }).click();
    // Named now and checked: Done ticks it.
    await expect.poll(() => marks()[4]).toEqual(["ticked", "checked"]);
    saveButton()?.click();
    await expect.poll(() => onSaved.mock.calls).toEqual([[3]]);
    expect(save.mock.calls[0]?.[0].map((one) => one.values)).toEqual([
      { name: "Alpha", size: "small" },
      { name: "Bravo the", size: "medium" },
      { name: "Foxtrot", size: "large" },
    ]);
  });

  test("after Done under look closer the next row still asking opens by itself, and Put back closes a row as it opened", async () => {
    await open();
    await inRow(4).getByRole("button", { name: "Add Name" }).click();
    await userEvent.keyboard("Foxtrot");
    // Nothing changed yet in a row just opened: no way back is offered until something has.
    await inRow(4).getByRole("button", { name: "Done" }).click();
    // The row in doubt after it opens, the cursor in its first box; its tick waits for its own Done.
    await expect.poll(() => rows()[5]?.hasAttribute("data-scan-open")).toBe(true);
    await expect.element(inRow(5).getByRole("textbox", { name: "Name" })).toHaveFocus();
    expect(inRow(5).getByRole("button", { name: "Put back" }).query()).toBeNull();
    await userEvent.keyboard("Echoes");
    await inRow(5).getByRole("button", { name: "Put back" }).click();
    await expect.element(inRow(5).getByRole("button", { name: "Edit Name, Echo" })).toBeVisible();
    expect(marks()[5]).toEqual(["unticked", "check"]);
    // Ticked by hand, a row no longer says to check it.
    await page.getByRole("checkbox", { name: "Add Echo, small" }).click();
    await expect.poll(() => marks()[5]).toEqual(["ticked"]);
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

  test("a value the page didn't give is offered by its own name, and only on a row that lacks one", async () => {
    const save = vi.fn<(rows: readonly ReviewRow<Key>[]) => Promise<ReviewSaved>>();
    await open(save, [
      row("Alpha", "small"),
      { reading: { values: { name: "Golf" }, unsure: [] }, source: "Golf" },
    ]);
    expect(rows().map((one) => !!one.querySelector("[data-scan-add='size']"))).toEqual([false, true]);
    // Tapped, the row opens with the cursor in that box; Escape closes it as it was, the value still offered.
    await inRow(1).getByRole("button", { name: "Add Size" }).click();
    await expect.element(inRow(1).getByRole("textbox", { name: "Size" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await expect.element(inRow(1).getByRole("button", { name: "Add Size" })).toBeVisible();
    await inRow(1).getByRole("button", { name: "Add Size" }).click();
    await userEvent.keyboard("huge{Enter}");
    // Filled and done, it is a value like the others, and the row has nothing left to add.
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
    // No page without such lines has their heading.
    expect(document.querySelector('[data-scan-part="missed"]')).toBeNull();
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

  test("Tick all with a box still open keeps what the box holds first: a row left with no name, or made a second of another, isn't ticked", async () => {
    const names = ["Golf", "Hotel", "India", "Juliett", "Kilo", "Lima"];
    const six = names.map((name) => row(name, "small"));
    // As an earlier look left them: the six unticked by hand.
    const left = tickRows(
      reviewRows(six, RULES),
      names.map((_, id) => id),
      false,
    );
    const { save } = await open(undefined, six, false, left);
    const states = () => rows().map((one) => one.getAttribute("data-scan-row"));
    const tickAll = async () =>
      userEvent.click(
        page.elementLocator(
          await found(() => document.querySelector<HTMLElement>('[data-scan-tick-all="on"]')),
        ),
      );
    // The name is emptied and the row not left: the button was drawn while the row still had its name.
    await inRow(0).getByRole("button", { name: "Edit Name, Golf" }).click();
    await inRow(0).getByRole("textbox", { name: "Name" }).fill("");
    await tickAll();
    await expect.poll(states).toEqual(["unticked", ...names.slice(1).map(() => "ticked")]);
    // The same for a row whose open box makes it the second of another.
    await userEvent.click(page.getByRole("button", { name: "Untick all" }));
    await expect.poll(states).toEqual(names.map(() => "unticked"));
    await inRow(2).getByRole("button", { name: "Edit Name, India" }).click();
    await inRow(2).getByRole("textbox", { name: "Name" }).fill("Hotel");
    await tickAll();
    await expect.poll(states).toEqual(["unticked", "ticked", "unticked", "ticked", "ticked", "ticked"]);
    await userEvent.click(page.getByRole("button", { name: "Add 4 things" }));
    await expect
      .poll(() => save.mock.calls[0]?.[0].map((one) => one.values.name))
      .toEqual(["Hotel", ...names.slice(3)]);
  });

  test("lines that gave no row stand under the rows as rows of their own: unticked, uncounted, out of Tick all, added by a tap", async () => {
    const names = ["Golf", "Hotel", "India", "Juliett", "Kilo"];
    const page7 = [
      ...names.map((name) => row(name, "small")),
      row("Lima", "small", { doubt: "missed" }),
      row(null, "large", { doubt: "missed" }),
    ];
    const left = tickRows(
      reviewRows(page7, RULES),
      names.map((_, id) => id),
      false,
    );
    const { save } = await open(undefined, page7, false, left);
    const part = await found(() => document.querySelector<HTMLElement>('[data-scan-part="missed"]'));
    const own = () =>
      [...part.querySelectorAll("[data-scan-row]")].map((one) => one.getAttribute("data-scan-row"));
    expect(own()).toEqual(["unticked", "unticked"]);
    // Until one is ticked it is its name and its line: its other values open with the tick.
    const lines = () => part.querySelectorAll("[data-scan-row-field]").length;
    expect(lines()).toBe(2);
    // They ask nothing: no badge, no "?", no count, though one has no name.
    expect(part.querySelector("[data-scan-badge], [data-doubt-mark]")).toBeNull();
    expect(document.querySelector("[data-scan-need-look]")).toBeNull();
    expect(part.querySelector<HTMLInputElement>('input[type="checkbox"]:disabled')).not.toBeNull();
    // Each shows the line it came from.
    expect(part.querySelectorAll("[data-scan-source]")).toHaveLength(2);
    await userEvent.click(
      page.elementLocator(
        await found(() => document.querySelector<HTMLElement>('[data-scan-tick-all="on"]')),
      ),
    );
    expect(own()).toEqual(["unticked", "unticked"]);
    await userEvent.click(page.getByRole("checkbox", { name: "Add Lima, small" }));
    await expect.poll(own).toEqual(["ticked", "unticked"]);
    expect(lines()).toBeGreaterThan(2);
    await userEvent.click(page.getByRole("button", { name: "Add 6 things" }));
    await expect
      .poll(() => save.mock.calls[0]?.[0].map((one) => one.values.name))
      .toEqual([...names, "Lima"]);
  });

  test("rows their page holds unticked count as one look at the foot, till none waits; one unticked by hand doesn't", async () => {
    const held = ["Golf", "Hotel", "India"].map((name) => row(name, "small", { doubt: "page" }));
    await open(undefined, held);
    const count = () => document.querySelector("[data-scan-need-look]")?.getAttribute("data-scan-need-look");
    await expect.poll(count).toBe("1");
    await userEvent.click(page.getByRole("checkbox", { name: "Add Golf, small" }));
    await expect.poll(() => rows()[0]?.getAttribute("data-scan-row")).toBe("ticked");
    // The person's own untick is their answer: it asks for no look again.
    await userEvent.click(page.getByRole("checkbox", { name: "Add Golf, small" }));
    await expect.poll(() => rows()[0]?.getAttribute("data-scan-row")).toBe("unticked");
    expect(count()).toBe("1");
    for (const name of ["Hotel", "India"])
      await userEvent.click(page.getByRole("checkbox", { name: `Add ${name}, small` }));
    await expect.poll(() => count() ?? null).toBeNull();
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
      ["unticked", "Not ticked (4)"],
    ]);
    const names = () =>
      rows().map(
        (one) =>
          /(\S+) \w+ as printed/.exec(one.querySelector("[data-scan-source]")?.textContent ?? "")?.[1] ??
          // A ticked row shows no printed line at rest: it is known by its tick's name.
          /^Add (\w+)/.exec(one.querySelector("input[type=checkbox]")?.getAttribute("aria-label") ?? "")?.[1],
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

  test("Save with a row still open keeps what its boxes hold", async () => {
    type Wide = Key | "note";
    const save = vi.fn<(rows: readonly ReviewRow<Wide>[]) => Promise<ReviewSaved>>();
    save.mockResolvedValue({ ok: true });
    await render(
      <ScanReview<Wide>
        found={[{ reading: { values: { name: "Alpha" }, unsure: [] }, source: "Alpha as printed" }]}
        fields={[
          { key: "name", label: "Name" },
          { key: "size", label: "Size" },
          { key: "note", label: "Note", long: true },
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
    await userEvent.keyboard("small{Enter}");
    // In a long box too Enter goes on; here it is the last, so it would be Done: typed and left open instead.
    await expect.element(page.getByRole("textbox", { name: "Note" })).toHaveFocus();
    await userEvent.keyboard("kept dry");
    await userEvent.click(page.getByRole("button", { name: "Add 1 things" }));
    await expect
      .poll(() => save.mock.calls[0]?.[0][0]?.values)
      .toEqual({ name: "Alpha", size: "small", note: "kept dry" });
  });

  test("a choice stays open through the arrow keys, and Enter in the last box keeps the one reached", async () => {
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
    await expect.element(page.elementLocator(choice)).toHaveFocus();
    // An arrow key's change, as a browser that changes a closed choice by key gives it (macOS opens the menu).
    for (const to of ["medium", "large"]) {
      choice.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
      choice.value = to;
      choice.dispatchEvent(new Event("change", { bubbles: true }));
      await expect.element(page.getByRole("combobox", { name: "Size" })).toHaveValue(to);
    }
    expect(choice.isConnected).toBe(true);
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByRole("button", { name: "Edit Size, LARGE" })).toBeVisible();
  });

  test("a row whose doubt is all in one value marks that value, opens with the cursor in it, and is asked nothing else", async () => {
    await open(undefined, [
      row("Alpha", "small"),
      {
        reading: { values: { name: "Golf" }, unsure: ["size"] },
        source: "Golf as printed",
        doubt: "unsure",
        byField: true,
      },
    ]);
    // The "?" stands where the value would be; the row has no badge of its own to guess from.
    expect(marks()[1]).toEqual(["unticked"]);
    expect(rows()[1]?.querySelector("[data-scan-add='size'] [data-doubt-mark]")).not.toBeNull();
    // Done on the row above it under "look closer" is not needed: a tap opens it on the value in doubt.
    await inRow(1).getByRole("button", { name: "Edit Name, Golf" }).click();
    await userEvent.keyboard("{Escape}");
    await inRow(1).getByRole("button", { name: "Add Size" }).click();
    await expect.element(inRow(1).getByRole("textbox", { name: "Size" })).toHaveFocus();
    expect(rows()[1]?.querySelector("[data-scan-said='size']")).not.toBeNull();
    await userEvent.keyboard("huge{Enter}");
    await expect.poll(() => marks()[1]).toEqual(["ticked", "checked"]);
  });
});

describe("a day for the whole page", () => {
  test("with none yet, Add waits until a day is picked, and the day reaches the save", async () => {
    const { save } = await open(undefined, FOUND, false, undefined, { label: "Day of these", value: null });
    await expect.poll(() => saveButton()?.disabled).toBe(true);
    await typeDay("scan-day", "2026-03-04");
    await expect.poll(() => saveButton()?.disabled).toBe(false);
    await userEvent.click(page.elementLocator(await found(saveButton)));
    await expect.poll(() => save.mock.calls[0]?.[3]).toBe("2026-03-04");
  });

  test("with a day to open on, it is shown, Add doesn't wait, and it reaches the save unless changed", async () => {
    const { save } = await open(undefined, FOUND, false, undefined, {
      label: "Day of these",
      value: "2026-01-09",
    });
    await expect.poll(() => postedDay("scan-day")).toBe("2026-01-09");
    expect(saveButton()?.disabled).toBe(false);
    await userEvent.click(page.elementLocator(await found(saveButton)));
    await expect.poll(() => save.mock.calls[0]?.[3]).toBe("2026-01-09");
  });

  test("a picked day settles its field in every row: one with nothing else against it ticks, the others stay", async () => {
    const inDoubt = (name: string, byField: boolean): ScanRow<Key> => ({
      reading: { values: { name }, unsure: ["size"] },
      source: `${name} as printed`,
      doubt: "unsure",
      ...(byField && { byField }),
    });
    const found = [inDoubt("Hotel", true), inDoubt("India", false)];
    await open(undefined, found, false, undefined, { label: "Day of these", value: null, settles: "size" });
    const ticks = () => rows().map((one) => one.getAttribute("data-scan-row"));
    await expect.poll(ticks).toEqual(["unticked", "unticked"]);
    await typeDay("scan-day", "2026-03-04");
    await expect.poll(ticks).toEqual(["ticked", "unticked"]);
  });

  test("a day the page offers is picked by one tap: every row that waits for the day takes it, and the field holds it", async () => {
    const waits = (name: string): ScanRow<Key> => ({
      reading: { values: { name }, unsure: ["size"] },
      source: `${name} as printed`,
      doubt: "unsure",
      byField: true,
    });
    await open(undefined, [waits("Hotel"), waits("India")], false, undefined, {
      label: "Day of these",
      value: null,
      settles: "size",
      offer: { said: "The same day as the rest?", label: "March 4", value: "2026-03-04" },
    });
    const ticks = () => rows().map((one) => one.getAttribute("data-scan-row"));
    await expect.poll(ticks).toEqual(["unticked", "unticked"]);
    const offer = () => document.querySelector<HTMLElement>("[data-scan-offer-day]")!;
    offer().click();
    await expect.poll(ticks).toEqual(["ticked", "ticked"]);
    await expect.poll(() => postedDay("scan-day")).toBe("2026-03-04");
    // Pressed again, the day is taken back and its rows wait for it as they opened.
    offer().click();
    await expect.poll(ticks).toEqual(["unticked", "unticked"]);
    await expect.poll(() => postedDay("scan-day")).toBe("");
  });

  test("the offered day taken back gives back the day typed before it, and its rows keep that day", async () => {
    const waits = (name: string): ScanRow<Key> => ({
      reading: { values: { name }, unsure: ["size"] },
      source: `${name} as printed`,
      doubt: "unsure",
      byField: true,
    });
    await open(undefined, [waits("Hotel"), waits("India")], false, undefined, {
      label: "Day of these",
      value: null,
      settles: "size",
      offer: { said: "The same day as the rest?", label: "March 4", value: "2026-03-04" },
    });
    const ticks = () => rows().map((one) => one.getAttribute("data-scan-row"));
    await typeDay("scan-day", "2026-03-09");
    await expect.poll(ticks).toEqual(["ticked", "ticked"]);
    const offer = () => document.querySelector<HTMLElement>("[data-scan-offer-day]")!;
    offer().click();
    await expect.poll(() => postedDay("scan-day")).toBe("2026-03-04");
    offer().click();
    await expect.poll(() => postedDay("scan-day")).toBe("2026-03-09");
    await expect.poll(ticks).toEqual(["ticked", "ticked"]);
  });

  test("a picked day never writes over one the page gave: a row with its day read, in doubt, keeps it and waits for a look", async () => {
    const row = (name: string, size?: string): ScanRow<Key> => ({
      reading: { values: { name, ...(size && { size }) }, unsure: ["size"] },
      source: `${name} as printed`,
      doubt: "unsure",
      byField: true,
    });
    await open(undefined, [row("Hotel"), row("India", "2")], false, undefined, {
      label: "Day of these",
      value: null,
      settles: "size",
    });
    const ticks = () => rows().map((one) => one.getAttribute("data-scan-row"));
    await expect.poll(ticks).toEqual(["unticked", "unticked"]);
    await typeDay("scan-day", "2026-03-04");
    await expect.poll(ticks).toEqual(["ticked", "unticked"]);
    expect(rows()[1]?.textContent).not.toContain("2026");
  });

  // The whole-diff review, 2026-12-24: opened again (Cancel, or Add and Undo), the rows had their day already
  // and were no longer "in doubt by it", so another day picked showed in the box and reached no row.
  test("opened again with rows an earlier look gave their day, another day picked is theirs", async () => {
    const row = (name: string): ScanRow<Key> => ({
      reading: { values: { name }, unsure: ["size"] },
      source: `${name} as printed`,
      doubt: "unsure",
      byField: true,
    });
    const page1 = [row("Hotel"), row("India")];
    const kept = settleAll(reviewRows(page1, RULES), new Set([0, 1]), "size", "2026-03-04", RULES);
    const { save } = await open(undefined, page1, false, kept, {
      label: "Day of these",
      value: "2026-03-04",
      settles: "size",
    });
    await typeDay("scan-day", "2026-03-05");
    await userEvent.click(page.elementLocator(await found(saveButton)));
    await expect
      .poll(() => save.mock.calls[0]?.[0].map((one) => one.values.size))
      .toEqual(["2026-03-05", "2026-03-05"]);
  });

  test("a row whose one doubt is the day carries no badge for it, and the foot says to pick the day first, until it is picked", async () => {
    const dayOnly: ScanRow<Key> = {
      reading: { values: { name: "Hotel" }, unsure: ["size"] },
      source: "Hotel as printed",
      doubt: "unsure",
      byField: true,
    };
    await open(undefined, [dayOnly], false, undefined, {
      label: "Day of these",
      value: null,
      settles: "size",
    });
    await found(() => document.querySelector("[data-scan-pick-day]"));
    expect(document.querySelector('[data-scan-badge="check"]')).toBeNull();
    expect(document.querySelector("[data-scan-need-look]")).toBeNull();
    await typeDay("scan-day", "2026-03-04");
    await expect.poll(() => document.querySelector("[data-scan-pick-day]")).toBeNull();
    // The rows it is said for carry it: a save sees the day in each.
    await expect.poll(() => rows()[0]?.getAttribute("data-scan-row")).toBe("ticked");
  });
});

describe("a heading in doubt, asked once over its rows", () => {
  type Dated = "name" | "day" | "printed";
  const rules: ReviewRules<Dated> = {
    name: "name",
    isHere: () => false,
    same: ({ name, day }) => `${name}\n${day}`,
  };
  /** A row whose day is in doubt: read as `day`, or not at all, off a date printed as `printed`. */
  const dated = (name: string, day: string | null, printed?: string, also = false): ScanRow<Dated> => ({
    reading: {
      values: { name, ...(day && { day }), ...(printed && { printed }) },
      unsure: also ? ["day", "name"] : ["day"],
    },
    source: `${name} as printed`,
    doubt: "unsure",
    byField: true,
  });
  const show = async (found: readonly ScanRow<Dated>[]) => {
    const save = vi.fn<(rows: readonly ReviewRow<Dated>[]) => Promise<ReviewSaved>>();
    save.mockResolvedValue({ ok: true });
    await render(
      <ScanReview
        found={found}
        fields={[{ key: "name", label: "Name" }]}
        rules={rules}
        words={{
          title: "What the page held",
          add: (count) => `Add ${count}`,
          summary: ({ name }) => name ?? "",
          // The line under the title follows the rows as they stand.
          lead: (now) => `${now.filter((one) => one.unsure.includes("day")).length} wait for their day`,
        }}
        groups={{
          of: ({ day }) => day ?? "",
          title: (day) => (day ? `On ${day}` : "No date"),
          by: "day",
          count: (count) => `${count} things`,
          // A made-up date of two numbers: either may be the month.
          ask: ({ printed }) => {
            // A star marks one from another page.
            const [a, b] = printed?.replace("*", "").split("/") ?? [];
            return a && b
              ? {
                  key: printed!,
                  title: printed!,
                  together: printed!.endsWith("*") ? "another page" : "one page",
                  said: `Read as ${printed}. Which day?`,
                  picks: [
                    { label: `month ${a}`, value: `2026-${a}-${b}`, way: "us" },
                    { label: `month ${b}`, value: `2026-${b}-${a}`, way: "dmy" },
                  ],
                }
              : null;
          },
        }}
        save={save}
        onSaved={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    return save;
  };
  const heads = () =>
    [...document.querySelectorAll("[data-scan-doubted]")].map((one) => [
      one.querySelector("h4")?.firstElementChild?.textContent,
      one.getAttribute("data-scan-doubted"),
    ]);
  const ticks = () => rows().map((one) => one.getAttribute("data-scan-row"));
  const pick = async (value: string) =>
    userEvent.click(
      page.elementLocator(
        await found(() => document.querySelector<HTMLElement>(`[data-scan-pick-group="${value}"]`)),
      ),
    );
  const pressed = () =>
    [...document.querySelectorAll('[data-scan-pick-group][aria-pressed="true"]')].map((one) =>
      one.getAttribute("data-scan-pick-group"),
    );

  test("a date that reads two ways is asked once: no row ticks before, every row takes the answer, and it can be changed", async () => {
    const save = await show([dated("Hotel", null, "03/04"), dated("India", null, "03/04")]);
    await expect.poll(heads).toEqual([["03/04read, but not sure", "open"]]);
    expect(ticks()).toEqual(["unticked", "unticked"]);
    // One thing to check, whatever the rows; no "Tick all" for a day nobody said; no mark on a row.
    expect(document.querySelector("[data-scan-need-look]")?.getAttribute("data-scan-need-look")).toBe("1");
    expect(document.querySelector("[data-scan-tick-all]")).toBeNull();
    expect(marks()).toEqual([["unticked"], ["unticked"]]);
    // A tick before the answer ticks nothing, and says what to do first.
    await userEvent.click(inRow(0).getByRole("checkbox"));
    await expect.element(inRow(0).getByText("Pick the day first")).toBeVisible();
    expect(ticks()).toEqual(["unticked", "unticked"]);
    expect(document.querySelector("[data-scan-lead]")?.textContent).toBe("2 wait for their day");
    await pick("2026-03-04");
    await expect.poll(ticks).toEqual(["ticked", "ticked"]);
    expect(document.querySelector("[data-scan-lead]")?.textContent).toBe("0 wait for their day");
    expect(heads()).toEqual([["On 2026-03-04", "settled"]]);
    expect(pressed()).toEqual(["2026-03-04"]);
    expect(document.querySelector("[data-scan-need-look]")).toBeNull();
    expect(rows()[0]?.textContent).not.toContain("Pick the day first");
    // The answers stay: the other one changes every row's day.
    await pick("2026-04-03");
    await expect.poll(pressed).toEqual(["2026-04-03"]);
    await userEvent.click(page.elementLocator(await found(saveButton)));
    await expect
      .poll(() => save.mock.calls[0]?.[0].map((one) => one.values.day))
      .toEqual(["2026-04-03", "2026-04-03"]);
  });

  test("one answer goes for every date nobody answered by hand, read the same way; one answered by hand is kept", async () => {
    await show([dated("Hotel", null, "03/04"), dated("India", "2026-05-06", "05/06")]);
    await expect.poll(() => heads().length).toBe(2);
    await pick("2026-04-03");
    await expect.poll(pressed).toEqual(["2026-04-03", "2026-06-05"]);
    // The second, answered by hand, stays as said when the first is changed.
    await pick("2026-05-06");
    await pick("2026-03-04");
    await expect.poll(pressed).toEqual(["2026-03-04", "2026-05-06"]);
    // And the first, answered by hand too, when the second is.
    await pick("2026-06-05");
    await expect.poll(pressed).toEqual(["2026-03-04", "2026-06-05"]);
  });

  test("an answer stays on its own page: another page's date waits for its own", async () => {
    await show([dated("Hotel", null, "03/04"), dated("India", null, "05/06*")]);
    await expect.poll(() => heads().length).toBe(2);
    await pick("2026-04-03");
    await expect.poll(pressed).toEqual(["2026-04-03"]);
    expect(ticks()).toEqual(["ticked", "unticked"]);
    expect(heads()[1]).toEqual(["05/06*read, but not sure", "open"]);
  });
});

test("a warning on a row's name shows under it at rest and under its box while the row is open, as the name is typed", async () => {
  await open(undefined, [row("Zulu", "small"), row("Alpha", "small")]);
  await expect
    .poll(() => rows()[0]?.querySelector("[data-scan-warning]")?.textContent ?? "")
    .toContain("Zulu");
  expect(rows()[1]?.querySelector("[data-scan-warning]")?.textContent ?? "").toBe("");
  // A tap on the name opens the row with the name's words selected: typing replaces them.
  await inRow(1).getByRole("button", { name: "Edit Name, Alpha" }).click();
  await expect.element(inRow(1).getByRole("textbox", { name: "Name" })).toHaveFocus();
  await userEvent.keyboard("Zulu");
  await expect
    .poll(() => rows()[1]?.querySelector("[data-scan-warning]")?.textContent ?? "")
    .toContain("Zulu");
});

// A list's row of an entry the group has (`ReviewWords.update`): it is written only as the person saw it, old →
// new, and ticked after seeing it.
describe("a row that would update an entry the group has", () => {
  /** Golf and Juliet are in the group, both small: a row of another size would change its one. */
  const HERE = ["Golf", "Juliet"];
  const openUpdates = async (found: readonly ScanRow<Key>[]) => {
    const save = vi.fn<(rows: readonly ReviewRow<Key>[]) => Promise<ReviewSaved>>();
    save.mockResolvedValue({ ok: true });
    await render(
      <ScanReview
        found={found}
        fields={[
          { key: "name", label: "Name" },
          { key: "size", label: "Size" },
        ]}
        rules={{
          name: "name",
          isHere: ({ name }) => (name && HERE.includes(name) ? "other" : false),
          same: ({ name }) => name ?? "",
        }}
        words={{
          title: "What the page held",
          add: (count, updates = 0) => `Add ${count - updates}, update ${updates}`,
          summary: ({ name, size }) => [name, size].filter(Boolean).join(", "),
          hereMore: (count) => `${count} here already`,
          updates: "New for things you have",
          // Two rows of its name: nothing says which is the one the group has.
          update: ({ id, values }, all) =>
            values.name &&
            HERE.includes(values.name) &&
            !all.some((other) => other.id !== id && other.values.name === values.name)
              ? {
                  note: `${values.name} is here. This would change:`,
                  changes:
                    values.size && values.size !== "small"
                      ? [
                          {
                            key: "size",
                            label: "Size",
                            text: `small → ${values.size}`,
                            heard: `Size: was small, now ${values.size}`,
                          },
                        ]
                      : [],
                }
              : null,
        }}
        save={save}
        onSaved={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    return save;
  };
  const tick = () => page.getByRole("checkbox", { name: /^Update Golf/ });
  const update = () => document.querySelector('[data-scan-part="updates"] [data-scan-row]');

  test("a box still open at Save is never written as the update that was ticked: the new lines show, unticked, and Save waits", async () => {
    const save = await openUpdates([row("Golf", "large"), row("Hotel", "small")]);
    await userEvent.click(tick());
    await expect.element(tick()).toBeChecked();
    // Fixed after the tick, and Save pressed with the box still open.
    await userEvent.click(page.getByRole("button", { name: "Fix it" }));
    await page.getByRole("textbox", { name: "Size" }).fill("huge");
    await userEvent.click(page.elementLocator(await found(saveButton)));
    await expect.poll(() => update()?.textContent ?? "").toContain("small → huge");
    expect(save).not.toHaveBeenCalled();
    await expect.element(tick()).not.toBeChecked();
    // Seen, ticked, saved: what is written is what the row says now.
    await userEvent.click(tick());
    await userEvent.click(page.elementLocator(await found(saveButton)));
    await expect.poll(() => save.mock.calls).toHaveLength(1);
    expect(save.mock.calls[0]?.[0].map((one) => [one.values.size, one.as])).toEqual([
      ["huge", "update"],
      ["small", undefined],
    ]);
  });

  test("a value fixed and closed with Done after the tick takes the tick off too", async () => {
    await openUpdates([row("Golf", "large"), row("Hotel", "small")]);
    await userEvent.click(tick());
    await userEvent.click(page.getByRole("button", { name: "Fix it" }));
    await page.getByRole("textbox", { name: "Size" }).fill("huge");
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector<HTMLElement>("[data-scan-done]"))),
    );
    await expect.poll(() => update()?.textContent ?? "").toContain("small → huge");
    await expect.element(tick()).not.toBeChecked();
  });

  test("a row ticked to be added that becomes an update loses that tick: it is never an update nobody ticked, nor a second entry", async () => {
    const save = await openUpdates([row("Golf", "large"), row("Golf", "tiny"), row("Hotel", "small")]);
    // Two rows named Golf: neither is an update, and the person ticks the first to add it.
    await userEvent.click(page.getByRole("checkbox", { name: "Add Golf, large" }));
    await expect.element(page.getByRole("checkbox", { name: "Add Golf, large" })).toBeChecked();
    // The second is set right: the first is now the one row of Golf, an update, and its tick is off.
    await userEvent.click(page.getByRole("button", { name: "Edit Size, tiny" }));
    await page.getByRole("textbox", { name: "Name" }).fill("India");
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector<HTMLElement>("[data-scan-done]"))),
    );
    await expect.element(tick()).not.toBeChecked();
    expect(save).not.toHaveBeenCalled();
  });

  test("a tap on a tick while another row's box is still open ticks nothing where that box changes what the tick means", async () => {
    await openUpdates([row("Golf", "large"), row("Golf", "tiny"), row("Hotel", "small")]);
    await userEvent.click(page.getByRole("button", { name: "Edit Size, tiny" }));
    await page.getByRole("textbox", { name: "Name" }).fill("India");
    // No Done: the tap on the first row's tick keeps the box, which makes that row an update.
    await userEvent.click(page.getByRole("checkbox", { name: "Add Golf, large" }));
    await expect.element(tick()).not.toBeChecked();
    await userEvent.click(tick());
    await expect.element(tick()).toBeChecked();
  });

  test("a tap to take a tick off a row that an open box just made a second of another leaves it off", async () => {
    await openUpdates([row("Hotl", "small"), row("Hotel", "small")]);
    await expect.element(page.getByRole("checkbox", { name: "Add Hotel, small" })).toBeChecked();
    // The first is set right in its box, which makes the second a twin; the tap on its tick, with no Done.
    await userEvent.click(page.getByRole("button", { name: "Edit Name, Hotl" }));
    await page.getByRole("textbox", { name: "Name" }).fill("Hotel");
    await userEvent.click(page.getByRole("checkbox", { name: "Add Hotel, small" }).last());
    // The row set right keeps its tick; the twin under it, held as a second of it, has none.
    await expect
      .poll(() => page.getByRole("checkbox", { name: "Add Hotel, small" }).elements().length)
      .toBe(2);
    await expect.element(page.getByRole("checkbox", { name: "Add Hotel, small" }).first()).toBeChecked();
    await expect.element(page.getByRole("checkbox", { name: "Add Hotel, small" }).last()).not.toBeChecked();
  });

  /** Golf's row taken as a new one, then its name set to Juliet, which the group has too, in a box left open. */
  const takenThenRenamed = async () => {
    const save = await openUpdates([row("Golf", "large"), row("Hotel", "small")]);
    await userEvent.click(page.getByRole("button", { name: "Add as a new one" }));
    await expect.element(page.getByRole("checkbox", { name: "Add Golf, large" })).toBeChecked();
    await userEvent.click(page.getByRole("button", { name: "Edit Name, Golf" }));
    await page.getByRole("textbox", { name: "Name" }).fill("Juliet");
    return save;
  };
  const juliet = () => page.getByRole("checkbox", { name: /^Update Juliet/ });

  test("a row taken as a new one, then renamed to another entry the group has, stands as that entry's update, unticked", async () => {
    await takenThenRenamed();
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector<HTMLElement>("[data-scan-done]"))),
    );
    // "Add as a new one" was said beside Golf, never beside Juliet: no second Juliet, and no update unseen.
    await expect.element(juliet()).not.toBeChecked();
    expect(update()?.textContent ?? "").toContain("small → large");
    await expect.element(page.getByRole("button", { name: "Add as a new one" })).toBeInTheDocument();
  });

  test("a row taken as a new one, then renamed to something the group lacks, says its tick is off, until it is ticked again", async () => {
    await openUpdates([row("Golf", "large"), row("Hotel", "small")]);
    await userEvent.click(page.getByRole("button", { name: "Add as a new one" }));
    await userEvent.click(page.getByRole("button", { name: "Edit Name, Golf" }));
    await page.getByRole("textbox", { name: "Name" }).fill("Kilo");
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector<HTMLElement>("[data-scan-done]"))),
    );
    const kilo = page.getByRole("checkbox", { name: "Add Kilo, large" });
    await expect.element(kilo).not.toBeChecked();
    const said = page.getByText(scanText.text.review.updateChanged);
    await expect.element(said).toBeVisible();
    await userEvent.click(kilo);
    await expect.element(kilo).toBeChecked();
    expect(said.query()).toBeNull();
  });

  test("that word goes once the row is opened again and closed with Done, as it does by its tick", async () => {
    await openUpdates([row("Golf", "large"), row("Hotel", "small")]);
    await userEvent.click(page.getByRole("button", { name: "Add as a new one" }));
    const done = async () =>
      userEvent.click(
        page.elementLocator(await found(() => document.querySelector<HTMLElement>("[data-scan-done]"))),
      );
    await userEvent.click(page.getByRole("button", { name: "Edit Name, Golf" }));
    await page.getByRole("textbox", { name: "Name" }).fill("Kilo");
    await done();
    const said = page.getByText(scanText.text.review.updateChanged);
    await expect.element(said).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Edit Name, Kilo" }));
    await done();
    await expect.element(page.getByRole("checkbox", { name: "Add Kilo, large" })).toBeChecked();
    expect(said.query()).toBeNull();
  });

  test("Save with that box still open adds nothing: the row shows as the other entry's update first", async () => {
    const save = await takenThenRenamed();
    await userEvent.click(page.elementLocator(await found(saveButton)));
    await expect.element(juliet()).not.toBeChecked();
    expect(save).not.toHaveBeenCalled();
  });
});

// One record's quick check (`one`): the promises of the check once kept apart (`ScanReviewOne`, gone at a merge),
// held by the one built on the page's own rows.
describe("the quick check of one record", () => {
  type Wide = Key | "note";
  const ONE: ReviewOne<Wide> = {
    line: "One made-up thing",
    also: (labels) => `Also read: ${labels}`,
    here: () => "Here already",
    doubt: "Compare it with the made-up thing",
  };
  const openOne = async (
    values: Partial<Record<Wide, string>>,
    long: readonly Wide[] = [],
    unsure: readonly Wide[] = [],
    more?: ReviewOne<Wide>["more"],
    update?: ReviewOne<Wide>["update"],
  ) => {
    const save = vi.fn<(rows: readonly ReviewRow<Wide>[]) => Promise<ReviewSaved>>();
    save.mockResolvedValue({ ok: true });
    const screen = await render(
      <ScanReview<Wide>
        one={{ ...ONE, more, update }}
        found={[{ reading: { values, unsure }, source: "A made-up thing as printed" }]}
        fields={[
          { key: "name", label: "Name" },
          { key: "size", label: "Size", long: long.includes("size") },
          { key: "note", label: "Note", long: long.includes("note") },
        ]}
        rules={{ name: "name", isHere: () => false, same: ({ name }) => name ?? "" }}
        words={{
          title: "What the label held",
          add: (count) => `Add ${count} things`,
          summary: ({ name }) => name ?? "",
        }}
        save={save}
        onSaved={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    return { save, screen };
  };

  test("a value read in doubt carries the one mark beside it and is counted at the foot, until it is looked at", async () => {
    await openOne({ name: "Golf", size: "small", note: "kept dry" }, [], ["size"]);
    const count = () =>
      document.querySelector("[data-scan-need-look]")?.getAttribute("data-scan-need-look") ?? null;
    const marked = () =>
      [...document.querySelectorAll("[data-scan-row-field]")]
        .filter((one) => one.querySelector('[data-doubt-mark="compact"]'))
        .map((one) => one.getAttribute("data-scan-row-field"));
    await expect.poll(marked).toEqual(["size"]);
    expect(count()).toBe("1");
    // Opened and closed with Done: the person looked, and nothing is left to count.
    await userEvent.click(page.getByRole("button", { name: /^Edit Size/ }));
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector<HTMLElement>("[data-scan-done]"))),
    );
    await expect.poll(count).toBeNull();
    expect(marked()).toEqual([]);
  });

  test("the way on to the full form stands at the end of the fields: the foot is Cancel and the one primary", async () => {
    const onPress = vi.fn<(row: ReviewRow<Wide>) => void>();
    await openOne({ name: "Golf", size: "small" }, [], [], { label: "More of it", onPress });
    const more = await found(() => document.querySelector<HTMLElement>("[data-scan-more]"));
    const foot = saveButton()?.parentElement;
    expect(foot?.contains(more)).toBe(false);
    expect([...(foot?.querySelectorAll("button") ?? [])]).toHaveLength(2);
    await userEvent.click(page.elementLocator(more));
    expect(onPress.mock.calls[0]?.[0].values).toEqual({ name: "Golf", size: "small" });
  });

  test("a record the group has is updated by the primary once a doubted change is looked at, and adding a second stays", async () => {
    const write = vi.fn<() => Promise<ReviewSaved>>();
    write.mockResolvedValue({ ok: true });
    const { save } = await openOne(
      { name: "Golf", size: "large" },
      [],
      ["size"],
      undefined,
      ({ values }) => ({
        note: "Golf is here already",
        line: "Compare, then update",
        // Worked out from the row as it stands: nothing to change once it says what is there.
        changes:
          values.size === "small"
            ? []
            : [{ key: "size", label: "Size", text: "small → large", heard: "Size: was small, now large" }],
        label: "Update it",
        addNew: "Add a second",
        save: write,
      }),
    );
    const change = await found(() => document.querySelector('[data-scan-change="size"]'));
    expect(change.querySelector("[data-doubt-mark]")).not.toBeNull();
    // A value it would write that is in doubt holds Update: its box opens, and nothing is written.
    await userEvent.click(page.getByRole("button", { name: "Update it" }));
    const done = await found(() => document.querySelector<HTMLElement>("[data-scan-done]"));
    expect(write).not.toHaveBeenCalled();
    // Looked at (Done), Update writes it.
    await userEvent.click(page.elementLocator(done));
    await userEvent.click(page.getByRole("button", { name: "Update it" }));
    await expect.poll(() => write.mock.calls).toHaveLength(1);
    expect(save).not.toHaveBeenCalled();
    await userEvent.click(page.getByRole("button", { name: "Add a second" }));
    await expect.poll(() => save.mock.calls).toHaveLength(1);
  });

  test("Update with a box still open that makes it another record's update writes nothing: its lines show first", async () => {
    const write = vi.fn<() => Promise<ReviewSaved>>();
    write.mockResolvedValue({ ok: true });
    await openOne({ name: "Golf", size: "large" }, [], [], undefined, ({ values }) => ({
      note: `${values.name} is here already`,
      line: "Compare, then update",
      changes: [{ key: "size", label: "Size", text: "small → large", heard: "Size: was small, now large" }],
      label: "Update it",
      addNew: "Add a second",
      save: write,
    }));
    await userEvent.click(page.getByRole("button", { name: /^Edit Name/ }));
    await page.getByRole("textbox", { name: "Name" }).fill("Hotel");
    await userEvent.click(page.getByRole("button", { name: "Update it" }));
    await expect.element(page.getByText("Hotel is here already")).toBeVisible();
    expect(write).not.toHaveBeenCalled();
    // Seen now, Update writes it.
    await userEvent.click(page.getByRole("button", { name: "Update it" }));
    await expect.poll(() => write.mock.calls).toHaveLength(1);
  });

  test("a value that says which record it is holds Update: in doubt, or not read where the record has one", async () => {
    const write = vi.fn<() => Promise<ReviewSaved>>();
    write.mockResolvedValue({ ok: true });
    const update: ReviewOne<Wide>["update"] = () => ({
      note: "Golf is here already",
      line: "Compare, then update",
      changes: [{ key: "size", label: "Size", text: "small → large", heard: "Size: was small, now large" }],
      by: ["note"],
      needs: ["note"],
      label: "Update it",
      addNew: "Add a second",
      save: write,
    });
    // No note was read, and the record has one: its box opens, and nothing is written until it is looked at.
    await openOne({ name: "Golf", size: "large" }, [], [], undefined, update);
    await userEvent.click(page.getByRole("button", { name: "Update it" }));
    const done = await found(() => document.querySelector<HTMLElement>("[data-scan-done]"));
    expect(write).not.toHaveBeenCalled();
    await userEvent.click(page.elementLocator(done));
    await userEvent.click(page.getByRole("button", { name: "Update it" }));
    await expect.poll(() => write.mock.calls).toHaveLength(1);
  });

  test("a note in doubt that says which record it is holds Update until it is looked at", async () => {
    const write = vi.fn<() => Promise<ReviewSaved>>();
    write.mockResolvedValue({ ok: true });
    await openOne({ name: "Golf", size: "large", note: "kept dry" }, [], ["note"], undefined, () => ({
      note: "Golf is here already",
      line: "Compare, then update",
      changes: [{ key: "size", label: "Size", text: "small → large", heard: "Size: was small, now large" }],
      by: ["note"],
      label: "Update it",
      addNew: "Add a second",
      save: write,
    }));
    await userEvent.click(page.getByRole("button", { name: "Update it" }));
    const done = await found(() => document.querySelector<HTMLElement>("[data-scan-done]"));
    expect(write).not.toHaveBeenCalled();
    await userEvent.click(page.elementLocator(done));
    await userEvent.click(page.getByRole("button", { name: "Update it" }));
    await expect.poll(() => write.mock.calls).toHaveLength(1);
  });

  test("with nothing new for the record the group has, the primary only closes, and adding a second stays beside it", async () => {
    const { save } = await openOne({ name: "Golf", size: "small" }, [], [], undefined, () => ({
      note: "Golf is here already, with nothing new",
      line: null,
      changes: [],
      label: "Update it",
      addNew: "Add a second",
      save: () => Promise.resolve({ ok: true }),
    }));
    await found(() => document.querySelector('[data-scan-refill="0"]'));
    expect(page.getByRole("button", { name: "Update it" }).elements()).toHaveLength(0);
    // A filled button never adds a second by habit: it closes, and nothing asks for a look.
    const primary = await found(() => document.querySelector<HTMLElement>("[data-scan-save]"));
    expect(document.querySelector("[data-scan-foot]")?.querySelectorAll("button")).toHaveLength(1);
    expect(document.querySelector("[data-scan-need-look], [data-scan-lead]")).toBeNull();
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector<HTMLElement>("[data-scan-add-new]"))),
    );
    await expect.poll(() => save.mock.calls).toHaveLength(1);
    expect(primary.textContent).not.toBe("Add a second");
  });

  // The check opens whole, every value a box: a tap on another box lands in it, and the one left keeps its words.
  test("a tap on another box lands there, and the box left keeps what was typed", async () => {
    const { save } = await openOne({ name: "Alpha", size: "small", note: "dry" }, ["size"]);
    await userEvent.click(page.getByRole("button", { name: "Edit Size, small" }));
    await page.getByRole("textbox", { name: "Size" }).fill("tiny");
    await userEvent.click(page.getByRole("textbox", { name: "Note" }));
    await expect.element(page.getByRole("textbox", { name: "Note" })).toHaveFocus();
    await expect.element(page.getByRole("textbox", { name: "Size" })).toHaveValue("tiny");
    await userEvent.click(page.elementLocator(await found(saveButton)));
    await expect
      .poll(() => save.mock.calls[0]?.[0][0]?.values)
      .toEqual({ name: "Alpha", size: "tiny", note: "dry" });
  });

  test("a finger's tap on another box moves nothing under it, and the box left is still a box with its words", async () => {
    await openOne({ name: "Alpha", size: "small", note: "dry" }, ["size"]);
    await userEvent.click(page.getByRole("button", { name: "Edit Size, small" }));
    await page.getByRole("textbox", { name: "Size" }).fill("tiny");
    const box = page.getByRole("textbox", { name: "Size" }).element() as HTMLElement;
    const aimed = page.getByRole("textbox", { name: "Note" }).element() as HTMLElement;
    const before = aimed.getBoundingClientRect().top;
    // A touch screen's order: the pointer goes down and up, and only then the box is left and the click comes.
    aimed.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "touch" }));
    aimed.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerType: "touch" }));
    box.blur();
    // React has had its turn: nothing has moved under the finger, though the box was left.
    await new Promise((done) => requestAnimationFrame(done));
    expect([aimed.getBoundingClientRect().top, aimed.isConnected, box.isConnected]).toEqual([
      before,
      true,
      true,
    ]);
    aimed.focus();
    aimed.click();
    await expect.element(page.getByRole("textbox", { name: "Note" })).toHaveFocus();
    await expect.element(page.getByRole("textbox", { name: "Size" })).toHaveValue("tiny");
    expect(aimed.getBoundingClientRect().top).toBe(before);
  });

  test("an empty box left empty stays a box, moving nothing, and adds no value of its own", async () => {
    const { save } = await openOne({ name: "Golf", note: "dry" });
    await userEvent.click(page.getByRole("button", { name: "Add Size" }));
    await expect.element(page.getByRole("textbox", { name: "Size" })).toHaveFocus();
    const top = () => page.getByRole("textbox", { name: "Note" }).element().getBoundingClientRect().top;
    const before = top();
    await userEvent.tab();
    await expect.element(page.getByRole("textbox", { name: "Size" })).toHaveValue("");
    expect(top()).toBe(before);
    await userEvent.click(page.elementLocator(await found(saveButton)));
    await expect
      .poll(() => save.mock.calls[0]?.[0].map((one) => one.values))
      .toEqual([{ name: "Golf", note: "dry" }]);
  });

  test("a value the label didn't give is offered by its name, and what is typed there is added with the rest", async () => {
    // Every value read: nothing to add is offered.
    const whole = await openOne({ name: "Alpha", size: "small", note: "dry" });
    await found(() => document.querySelector("[data-scan-row]"));
    expect(document.querySelector("[data-scan-add]")).toBeNull();
    await whole.screen.unmount();
    const { save } = await openOne({ name: "Golf", note: "dry" });
    await userEvent.click(page.getByRole("button", { name: "Add Size" }));
    await expect.element(page.getByRole("textbox", { name: "Size" })).toHaveFocus();
    await page.getByRole("textbox", { name: "Size" }).fill("huge");
    await userEvent.click(page.elementLocator(await found(saveButton)));
    await expect
      .poll(() => save.mock.calls[0]?.[0].map((one) => one.values))
      .toEqual([{ name: "Golf", size: "huge", note: "dry" }]);
  });

  test("words typed in a second empty box stay there: the cursor never jumps back to the first", async () => {
    const { save } = await openOne({ name: "Alpha" });
    await userEvent.click(page.getByRole("button", { name: "Add Size" }));
    await userEvent.keyboard("small");
    await userEvent.click(page.getByRole("textbox", { name: "Note" }));
    await userEvent.keyboard("kept dry");
    await userEvent.click(page.elementLocator(await found(saveButton)));
    await expect
      .poll(() => save.mock.calls[0]?.[0][0]?.values)
      .toEqual({ name: "Alpha", size: "small", note: "kept dry" });
  });
});

describe("a page that is saved itself, its rows under the kinds of thing they are", () => {
  const openPage = async (found: readonly ScanRow<Key>[], extra: { onRows?: () => void } = {}) => {
    const save = vi.fn<(rows: readonly ReviewRow<Key>[]) => Promise<ReviewSaved>>();
    save.mockResolvedValue({ ok: true });
    await render(
      <ScanReview
        {...extra}
        found={found}
        fields={[
          { key: "name", label: "Name" },
          { key: "size", label: "When", input: "moment", say: (value) => `at ${value}` },
        ]}
        rules={RULES}
        words={{ title: "A page", add: (count) => `Save ${count}`, summary: ({ name }) => name ?? "" }}
        groups={{
          of: ({ name }) => (name && name < "C" ? "2early" : "1late"),
          title: (key) => key,
          count: (count) => `${count} ticked`,
          whole: { tickFrom: 2, beside: (key) => key === "1late" && <span data-beside="">A choice</span> },
        }}
        about={<p data-page-itself="">The page itself</p>}
        saveNone="Save the page"
        save={save}
        onSaved={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    return save;
  };
  const NOON = "2026-12-18T12:00";
  const PAGE = [
    row("Alpha", NOON),
    row("Bravo", NOON, { doubt: "unsure" }),
    row("Charlie", NOON, { doubt: "stopped" }),
    row("Echo", NOON),
  ];

  test("each heading holds its own rows, the ticked before the unticked, and says how many are ticked", async () => {
    await openPage(PAGE);
    const groups = [...document.querySelectorAll<HTMLElement>("[data-scan-group]")];
    expect(groups.map((one) => one.dataset.scanGroup)).toEqual(["2early", "1late"]);
    expect(
      groups.map((one) =>
        [...one.querySelectorAll<HTMLElement>("[data-scan-row]")].map((each) => each.dataset.scanRow),
      ),
    ).toEqual([
      ["ticked", "unticked"],
      ["ticked", "unticked"],
    ]);
    expect(groups.map((one) => !!one.querySelector("[data-beside]"))).toEqual([false, true]);
    expect(document.querySelector("[data-scan-part]")).toBeNull();
    await inRow(0).getByRole("checkbox").click();
    await expect.poll(() => groups[0]?.querySelector("h4")?.textContent).toContain("0 ticked");
  });

  test("with no row ticked Save hands over none, the page being what is saved", async () => {
    const save = await openPage([row("Bravo", NOON, { doubt: "unsure" })]);
    expect(saveButton()?.textContent).toBe("Save the page");
    await userEvent.click(page.elementLocator(await found(saveButton)));
    expect(save.mock.calls[0]?.[0]).toEqual([]);
  });

  test("a moment is typed in the phone's own box for one, and kept as it is written", async () => {
    const save = await openPage([row("Alpha", NOON)]);
    await inRow(0)
      .getByRole("button", { name: `Edit When, at ${NOON}` })
      .click();
    const box = await found(() => document.querySelector<HTMLInputElement>('[data-scan-box="size"]'));
    expect(box.type).toBe("datetime-local");
    await userEvent.fill(page.elementLocator(box), "2026-12-19T06:40");
    await userEvent.click(page.elementLocator(await found(saveButton)));
    await expect.poll(() => save.mock.calls[0]?.[0][0]?.values.size).toBe("2026-12-19T06:40");
  });
});

import type { ScanRow } from "@caretook/data/domain";
import type { ReviewRow, ReviewRules } from "~/lib/scan/reviewRows";
import type { ReviewDay, ReviewOne, ReviewSaved } from "./ScanReview";

import { scan as scanText } from "@caretook/data/i18n";
import { describe, expect, test, vi } from "vitest";
import { MemoryRouter } from "react-router";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { closeTopLayer } from "~/components/ui";
import { reviewRows, settleAll } from "~/lib/scan/reviewRows";
import { postedDay, typeDay } from "../../../test/dayField";
import { realGuard } from "../../../test/holdTimers";
import { found } from "../../../test/found";
import { getByCss } from "../../../test/locators";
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
const tap = async (selector: string) =>
  userEvent.click(page.elementLocator(await found(() => document.querySelector<HTMLElement>(selector))));
/** The other lines, closed until a tap on their heading. */
const openOthers = () => tap("[data-scan-part=others] summary");
/** The row on the one card that asks. */
const onCard = async () =>
  page.elementLocator(await found(() => document.querySelector<HTMLElement>("[data-scan-now]")));
/** How many are to check, as said at the foot: beside the primary, or by it. */
const toCheck = () =>
  parseInt(document.querySelector("[data-scan-need-look], [data-scan-leads]")?.textContent ?? "0");
const saveButton = () => document.querySelector<HTMLButtonElement>("[data-scan-save]");

describe("the review of a scanned page", () => {
  test("ticks the sure rows, says why the others aren't, and shows each one's printed line", async () => {
    await open();
    expect(marks()).toEqual([
      ["ticked"],
      ["ticked"],
      ["unticked", "noName"],
      ["unticked", "stopped"],
      ["unticked", "here"],
    ]);
    // What was printed shows at rest only on a row to look at: one read clearly keeps it for the tap that opens it.
    const sources = rows().map((one) => one.querySelector("[data-scan-source]")?.textContent ?? null);
    expect(sources.slice(0, 2)).toEqual([null, null]);
    expect(
      sources.slice(2).map((said, i) => !!said?.includes(FOUND[[4, 2, 3][i]!]?.source ?? "?")),
    ).not.toContain(false);
    // The one asked about has no tick of its own; the other lines have, for a hand.
    expect((await onCard()).getByRole("checkbox").elements()).toHaveLength(0);
    expect(saveButton()?.textContent).toContain("2");
    await openOthers();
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
    // Nothing opens by itself.
    expect(document.querySelector("[data-scan-open]")).toBeNull();
    // A row with no name says so where the name would be; opened, the names to pick stand under its box.
    await inRow(2).getByRole("button", { name: "Add Name" }).click();
    await expect.element(inRow(2).getByRole("textbox", { name: "Name" })).toHaveFocus();
    await userEvent.keyboard("Fox");
    await inRow(2).getByRole("button", { name: "Foxtrot" }).click();
    await inRow(2).getByRole("button", { name: "Done" }).click();
    // Named now and checked: Done ticks it, and it leaves the card.
    await expect
      .poll(() =>
        document.querySelector("[data-scan-part=checked] [data-scan-row]")?.getAttribute("data-scan-row"),
      )
      .toBe("ticked");
    saveButton()?.click();
    await expect.poll(() => onSaved.mock.calls).toEqual([[3]]);
    expect(save.mock.calls[0]?.[0].map((one) => one.values)).toEqual([
      { name: "Alpha", size: "small" },
      { name: "Bravo the", size: "medium" },
      { name: "Foxtrot", size: "large" },
    ]);
  });

  test("after Done on a row to look at the next one takes its place on the card, closed, and Put back closes a row as it opened", async () => {
    await open();
    await (await onCard()).getByRole("button", { name: "Add Name" }).click();
    await userEvent.keyboard("Foxtrot");
    await (await onCard()).getByRole("button", { name: "Done" }).click();
    await expect.element(page.getByRole("button", { name: "Edit Name, Echo" })).toBeVisible();
    expect(document.querySelector("[data-scan-open]")).toBeNull();
    // Nothing changed yet in a row just opened: no way back is offered until something has.
    await (await onCard()).getByRole("button", { name: "Edit Name, Echo" }).click();
    expect((await onCard()).getByRole("button", { name: "Put back" }).query()).toBeNull();
    await userEvent.keyboard("Echoes");
    await (await onCard()).getByRole("button", { name: "Put back" }).click();
    await expect.element((await onCard()).getByRole("button", { name: "Edit Name, Echo" })).toBeVisible();
    // Said yes to, a row no longer says to check it.
    await tap("[data-scan-now] [data-scan-yes]");
    await expect.poll(() => marks()[2]).toEqual(["ticked"]);
  });

  test("one thing to check shows at a time; answered or left out it moves to Checked, the newest on top, and asks again there", async () => {
    await open(undefined, [
      row("Alpha", "small"),
      ...["Golf", "Hotel", "India"].map((name) => row(name, "small", { doubt: "unsure" })),
    ]);
    const at = () => document.querySelector("[data-scan-at]")?.textContent;
    const checked = () =>
      [...document.querySelectorAll("[data-scan-answered-thing]")].map((one) => [
        /Golf|Hotel|India/.exec(one.textContent)?.[0],
        one.querySelector("[data-scan-row]")?.getAttribute("data-scan-row"),
      ]);
    const asked = () =>
      /Golf|Hotel|India/.exec(document.querySelector("[data-scan-now]")?.textContent ?? "")?.[0];
    expect([asked(), at(), toCheck(), checked()]).toEqual(["Golf", "1 of 3", 3, []]);
    await tap("[data-scan-now] [data-scan-yes]");
    await expect.poll(asked).toBe("Hotel");
    expect([at(), toCheck(), checked()]).toEqual(["2 of 3", 2, [["Golf", "ticked"]]]);
    await tap("[data-scan-now] [data-scan-leave-out]");
    await expect.poll(asked).toBe("India");
    expect(checked()).toEqual([
      ["Hotel", "unticked"],
      ["Golf", "ticked"],
    ]);
    // Changed there, it asks there, and the card stays at its own.
    await tap("[data-scan-answered-thing] [data-scan-reopen]");
    await tap("[data-scan-answered-thing] [data-scan-yes]");
    await expect.poll(checked).toEqual([
      ["Hotel", "ticked"],
      ["Golf", "ticked"],
    ]);
    expect(asked()).toBe("India");
    // The last one answered, the focus goes on to what was checked.
    await tap("[data-scan-now] [data-scan-yes]");
    await expect.poll(() => document.querySelector("[data-scan-part=to-check]")).toBeNull();
    await expect
      .poll(() => document.activeElement?.closest<HTMLElement>("[data-scan-part]")?.dataset.scanPart)
      .toBe("checked");
  });

  test("the next card's first answer is brought into view where the card opens under the foot", async () => {
    await page.viewport(320, 600);
    await open(undefined, [
      row("Alpha", "small"),
      row("Golf", "small", { doubt: "unsure" }),
      row("Hotel", "small\n".repeat(4), { doubt: "unsure" }),
    ]);
    const scroller = await found(() => document.querySelector<HTMLElement>("[data-scan-scroll]"));
    const yes = () => document.querySelector<HTMLElement>("[data-scan-now] [data-scan-yes]")!;
    // The first card's yes just in view: the longer card's would open below.
    scroller.scrollTop += yes().getBoundingClientRect().bottom + 4 - scroller.getBoundingClientRect().bottom;
    yes().click();
    await expect.poll(() => document.querySelector("[data-scan-now]")?.textContent).toContain("Hotel");
    await expect
      .poll(() => yes().getBoundingClientRect().bottom <= scroller.getBoundingClientRect().bottom)
      .toBe(true);
  });

  test("a row left out with its doubt is unmarked under Checked, and has its mark back once it is added", async () => {
    await open(undefined, [
      row("Alpha", "small"),
      {
        ...row("Golf", "small", { doubt: "unsure" }),
        reading: { values: { name: "Golf", size: "small" }, unsure: ["size"] },
      },
    ]);
    await tap("[data-scan-now] [data-scan-leave-out]");
    const left = () => document.querySelector("[data-scan-answered-thing]");
    await expect.poll(() => left()?.querySelector("[data-scan-badge=left]")).not.toBeNull();
    expect(left()?.querySelector("[data-doubt-mark]")).toBeNull();
    await tap("[data-scan-answered-thing] [data-scan-reopen]");
    await expect.poll(() => left()?.querySelector("[data-scan-badge=left]")).toBeNull();
    expect(left()?.querySelector("[data-doubt-mark]")).not.toBeNull();
  });

  test("the next card takes the focus on its question, and a second tap in the same place answers nothing", async () => {
    realGuard();
    await open(
      undefined,
      ["Golf", "Hotel", "India"].map((name) => row(name, "small", { doubt: "unsure" })),
    );
    const yes = await found(() => document.querySelector<HTMLElement>("[data-scan-now] [data-scan-yes]"));
    const box = yes.getBoundingClientRect();
    /** A finger's tap where the button was, whatever is there now. */
    const again = () =>
      document
        .elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
        ?.closest("button")
        ?.click();
    again();
    await expect.poll(() => document.querySelector("[data-scan-now]")?.textContent).toContain("Hotel");
    again();
    await expect.poll(() => document.activeElement?.tagName).toBe("H3");
    expect(document.querySelectorAll("[data-scan-answered-thing]")).toHaveLength(1);
    // A moment later it can be tapped.
    await tap("[data-scan-now] [data-scan-yes]");
    await expect.poll(() => document.querySelectorAll("[data-scan-answered-thing]").length).toBe(2);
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
    await openOthers();
    await inRow(3).getByRole("button", { name: "Edit Name, Charlie" }).click();
    await inRow(3).getByRole("textbox", { name: "Name" }).fill("Charles");
    await userEvent.keyboard("{Escape}");
    await expect.element(inRow(3).getByRole("button", { name: "Edit Name, Charlie" })).toBeVisible();
    expect(onCancel).not.toHaveBeenCalled();
    expect(marks()[3]).toEqual(["unticked", "stopped"]);
    // Nothing was changed, so Cancel has nothing to ask about.
    await page.getByRole("button", { name: "Cancel" }).click();
    expect(onCancel).toHaveBeenCalledOnce();
  });

  test("the phone's Back closes the open row first, wherever the focus is, and only then leaves the review", async () => {
    const { onCancel } = await open();
    await inRow(0).getByRole("button", { name: "Edit Name, Alpha" }).click();
    await inRow(0).getByRole("textbox", { name: "Name" }).fill("Alphas");
    (document.activeElement as HTMLElement).blur();
    expect(closeTopLayer()).toBe(true);
    await expect.poll(() => document.querySelector("[data-scan-open]")).toBeNull();
    await expect.element(inRow(0).getByRole("button", { name: "Edit Name, Alpha" })).toBeVisible();
    expect(onCancel).not.toHaveBeenCalled();
    expect(closeTopLayer()).toBe(true);
    await expect.poll(() => onCancel.mock.calls.length).toBe(1);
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

  test("lines that gave no row stand among the other lines, closed: unticked, uncounted, added by a tap", async () => {
    const { save } = await open(undefined, [
      row("Golf", "small"),
      row("Lima", "small", { doubt: "missed" }),
      row(null, "large", { doubt: "missed" }),
    ]);
    const part = await found(() => document.querySelector<HTMLDetailsElement>('[data-scan-part="others"]'));
    expect(part.open).toBe(false);
    const own = () =>
      [...part.querySelectorAll("[data-scan-row]")].map((one) => one.getAttribute("data-scan-row"));
    expect(own()).toEqual(["unticked", "unticked"]);
    // Until one is ticked it is its name and its line: its other values open with the tick.
    const lines = () => part.querySelectorAll("[data-scan-row-field]").length;
    expect(lines()).toBe(2);
    // They ask nothing: no badge, no "?", no count, though one has no name.
    expect(part.querySelector("[data-scan-badge], [data-doubt-mark]")).toBeNull();
    expect(toCheck()).toBe(0);
    expect(part.querySelector<HTMLInputElement>('input[type="checkbox"]:disabled')).not.toBeNull();
    // Each shows the line it came from.
    expect(part.querySelectorAll("[data-scan-source]")).toHaveLength(2);
    await openOthers();
    await userEvent.click(page.getByRole("checkbox", { name: "Add Lima, small" }));
    await expect.poll(own).toEqual(["ticked", "unticked"]);
    expect(lines()).toBeGreaterThan(2);
    await userEvent.click(page.getByRole("button", { name: "Add 2 things" }));
    await expect.poll(() => save.mock.calls[0]?.[0].map((one) => one.values.name)).toEqual(["Golf", "Lima"]);
  });

  test("rows their page holds unticked are each asked; one unticked by hand since doesn't ask again", async () => {
    await open(
      undefined,
      ["Golf", "Hotel", "India"].map((name) => row(name, "small", { doubt: "page" })),
    );
    await expect.poll(toCheck).toBe(3);
    await tap("[data-scan-now] [data-scan-yes]");
    await expect.poll(toCheck).toBe(2);
    const golf = page.getByRole("checkbox", { name: "Add Golf, small" });
    await userEvent.click(golf);
    await expect.element(golf).not.toBeChecked();
    expect(toCheck()).toBe(2);
  });

  test("what was read clearly stands first, then the one card, then the rest, and a row unticked stays where it is", async () => {
    await open();
    const parts = () =>
      [...document.querySelectorAll<HTMLElement>("[data-scan-part]")].map((one) => one.dataset.scanPart);
    await expect.poll(parts).toEqual(["ticked", "to-check", "others"]);
    const names = () =>
      [...document.querySelectorAll<HTMLElement>("[data-scan-line]")].map((one) => one.dataset.scanLine);
    const before = names();
    await userEvent.click(page.getByRole("checkbox", { name: "Add Alpha, small" }));
    await expect.poll(() => rows()[0]?.getAttribute("data-scan-row")).toBe("unticked");
    expect(names()).toEqual(before);
    expect(parts()).toEqual(["ticked", "to-check", "others"]);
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
    // Unticked at the last look, it opens so.
    await expect
      .poll(() =>
        rows()
          .find((one) => one.textContent.includes("Alpha"))
          ?.getAttribute("data-scan-row"),
      )
      .toBe("unticked");
  });

  test("words a box can't keep hold the row open at Skip and at Read as, and leaving drops them alone", async () => {
    const kept: ReviewRow<Key>[][] = [];
    const [onSkip, onChange, onCancel] = [vi.fn(), vi.fn(), vi.fn()];
    await render(
      <MemoryRouter>
        <ScanReview<Key>
          found={FOUND.slice(0, 2)}
          fields={[
            { key: "name", label: "Name" },
            { key: "size", label: "Size", waits: (typed) => typed.includes("?") },
          ]}
          rules={RULES}
          words={{ title: "Page", add: (count) => `Add ${count}`, summary: ({ name }) => name ?? "" }}
          step={{ at: 1, of: 2 }}
          keep={(now) => kept.push([...now])}
          readAs={{
            as: "page",
            ways: [
              { id: "page", label: "Page" },
              { id: "text", label: "Text" },
            ],
            onChange,
          }}
          save={vi.fn<() => Promise<ReviewSaved>>()}
          onSaved={vi.fn()}
          onSkip={onSkip}
          onCancel={onCancel}
        />
      </MemoryRouter>,
    );
    await userEvent.click(page.getByRole("checkbox", { name: "Add Alpha" }));
    await inRow(1).getByRole("button", { name: "Edit Size, large" }).click();
    const box = getByCss('[data-scan-open] [data-scan-box="size"]');
    await userEvent.fill(box, "small? large?");
    await userEvent.click(page.getByRole("button", { name: "Skip" }));
    await expect.element(box).toHaveFocus();
    await tap("[data-scan-read-as] button");
    await userEvent.click(page.getByRole("menuitemradio", { name: "Text" }));
    await expect.element(box).toHaveValue("small? large?");
    expect([onSkip, onChange].map((one) => one.mock.calls.length)).toEqual([0, 0]);
    expect(kept).toEqual([]);

    await userEvent.click(page.getByRole("button", { name: "Cancel" }));
    await expect.element(page.getByText(scanText.text.review.leaveTimeMessage)).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: scanText.text.review.leave, exact: true }));
    await expect.poll(() => onCancel.mock.calls.length).toBe(1);
    expect(kept.at(-1)?.map(({ ticked, values }) => [ticked, values.size])).toEqual([
      [false, "small"],
      [true, "large"],
    ]);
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
    // Done on the row above it is not needed: a tap opens it on the value in doubt.
    await inRow(1).getByRole("button", { name: "Edit Name, Golf" }).click();
    await userEvent.keyboard("{Escape}");
    await inRow(1).getByRole("button", { name: "Add Size" }).click();
    await expect.element(inRow(1).getByRole("textbox", { name: "Size" })).toHaveFocus();
    expect(rows()[1]?.querySelector("[data-scan-said='size']")).not.toBeNull();
    await userEvent.keyboard("huge{Enter}");
    await expect.poll(() => marks()[1]).toEqual(["ticked"]);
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
    await tap("[data-scan-part=checked] [data-scan-reopen]");
    await expect.poll(() => postedDay("scan-day")).toBe("2026-01-09");
    expect(saveButton()?.disabled).toBe(false);
    await userEvent.click(page.elementLocator(await found(saveButton)));
    await expect.poll(() => save.mock.calls[0]?.[3]).toBe("2026-01-09");
  });

  test("a picked day settles its field in every row: one with nothing else against it is saved, the others wait", async () => {
    const inDoubt = (name: string, byField: boolean): ScanRow<Key> => ({
      reading: { values: { name }, unsure: ["size"] },
      source: `${name} as printed`,
      doubt: "unsure",
      ...(byField && { byField }),
    });
    const found = [inDoubt("Hotel", true), inDoubt("India", false)];
    const { save } = await open(undefined, found, false, undefined, {
      label: "Day of these",
      value: null,
      settles: "size",
    });
    const ticks = () => rows().map((one) => one.getAttribute("data-scan-row"));
    // Its tick shows what the day will do; until then the button goes to the day, the one thing asked.
    await expect.poll(ticks).toEqual(["ticked"]);
    saveButton()?.click();
    await typeDay("scan-day", "2026-03-04");
    await tap("[data-scan-use-day]");
    await expect.poll(() => saveButton()?.textContent).toBe("Add 1 things");
    expect(save).not.toHaveBeenCalled();
    expect(ticks()).toEqual(["ticked", "unticked"]);
  });

  test("a day the page offers is picked by one tap for every row that waits, and the field holds it; taken back it gives back the day typed before it, or none", async () => {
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
    const leads = () => document.querySelector("[data-scan-leads]") !== null;
    await expect.poll(leads).toBe(true);
    const offer = () => document.querySelector<HTMLElement>("[data-scan-offer-day]")!;
    offer().click();
    await expect.poll(leads).toBe(false);
    await expect.poll(() => document.querySelector("[data-scan-part=to-check]")).toBeNull();
    // Opened again in Checked and pressed again, the day is taken back and its rows wait for it as they opened.
    await tap("[data-scan-part=checked] [data-scan-reopen]");
    await expect.poll(() => postedDay("scan-day")).toBe("2026-03-04");
    offer().click();
    await expect.poll(leads).toBe(true);
    await expect.poll(() => postedDay("scan-day")).toBe("");
    // With a day typed before it, that one is back, and its rows keep it.
    const ticks = () => rows().map((one) => one.getAttribute("data-scan-row"));
    await typeDay("scan-day", "2026-03-09");
    await expect.poll(ticks).toEqual(["ticked", "ticked"]);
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
    await expect.poll(ticks).toEqual(["ticked", "unticked"]);
    await typeDay("scan-day", "2026-03-04");
    await tap("[data-scan-use-day]");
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
    await tap("[data-scan-part=checked] [data-scan-reopen]");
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
  const ticks = () => rows().map((one) => one.getAttribute("data-scan-row"));
  const card = () => document.querySelector("[data-scan-now] h3")?.textContent;
  const checked = () =>
    [...document.querySelectorAll("[data-scan-part=checked] [data-scan-dated] h4")].map(
      (one) => one.firstElementChild?.textContent,
    );
  const pick = (value: string) => tap(`[data-scan-pick-group="${value}"]`);
  /** "Change" of a date answered, by its place in Checked: the newest is first. */
  const change = async (at: number) =>
    userEvent.click(
      page.elementLocator(
        await found(
          () => document.querySelectorAll<HTMLElement>("[data-scan-dated] h4 [data-scan-reopen]")[at],
        ),
      ),
    );

  test("a date that reads two ways is asked once: every row takes the answer, and it can be changed", async () => {
    const save = await show([dated("Hotel", null, "03/04"), dated("India", null, "03/04")]);
    // One thing to check, whatever the rows; whose date it is stands over it.
    expect(toCheck()).toBe(1);
    expect(document.querySelector("[data-scan-now]")?.textContent).toMatch(/Hotel.*India/);
    expect(document.querySelector("[data-scan-lead]")?.textContent).toBe("2 wait for their day");
    await pick("2026-03-04");
    await expect.poll(ticks).toEqual(["ticked", "ticked"]);
    expect(document.querySelector("[data-scan-lead]")?.textContent).toBe("0 wait for their day");
    expect([card(), checked()]).toEqual([undefined, ["On 2026-03-04"]]);
    // The other day, picked after all, changes every row's.
    await change(0);
    await pick("2026-04-03");
    await expect.poll(checked).toEqual(["On 2026-04-03"]);
    await userEvent.click(page.elementLocator(await found(saveButton)));
    await expect
      .poll(() => save.mock.calls[0]?.[0].map((one) => one.values.day))
      .toEqual(["2026-04-03", "2026-04-03"]);
  });

  test("one answer goes for every date nobody answered by hand, read the same way; one answered by hand is kept", async () => {
    await show([dated("Hotel", null, "03/04"), dated("India", "2026-05-06", "05/06")]);
    await pick("2026-04-03");
    // Both are answered by the one tap.
    await expect.poll(() => checked().sort()).toEqual(["On 2026-04-03", "On 2026-06-05"]);
    const at = (day: string) => checked().indexOf(`On ${day}`);
    // The second, answered by hand, stays as said when the first is changed.
    await change(at("2026-06-05"));
    await pick("2026-05-06");
    await expect.poll(() => at("2026-05-06")).toBeGreaterThan(-1);
    await change(at("2026-04-03"));
    await pick("2026-03-04");
    await expect.poll(() => checked().sort()).toEqual(["On 2026-03-04", "On 2026-05-06"]);
  });

  test("an answer stays on its own page: another page's date waits for its own", async () => {
    await show([dated("Hotel", null, "03/04"), dated("India", null, "05/06*")]);
    await pick("2026-04-03");
    await expect.poll(checked).toEqual(["On 2026-04-03"]);
    await expect.poll(toCheck).toBe(1);
    expect(card()).toBeDefined();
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
  const yes = () => tap("[data-scan-yes]");
  /** What it asks, on its card or, once answered, where it stands in Checked. */
  const asks = () => document.querySelector("[data-scan-act=change]");

  test("a value fixed after the tick takes the tick off, closed with Done or still open at Save: the new lines show, and Save waits", async () => {
    const save = await openUpdates([row("Golf", "large"), row("Hotel", "small")]);
    await yes();
    await expect.element(tick()).toBeChecked();
    // Fixed after the tick, and Save pressed with the box still open.
    await userEvent.click(page.getByRole("button", { name: "Edit Name, Golf" }));
    await page.getByRole("textbox", { name: "Size" }).fill("huge");
    await userEvent.click(page.elementLocator(await found(saveButton)));
    await expect.poll(() => asks()?.textContent ?? "").toContain("small → huge");
    expect(save).not.toHaveBeenCalled();
    await yes();
    await expect.element(tick()).toBeChecked();
    // Fixed and closed with Done, it asks again too, for what it would change now.
    await userEvent.click(page.getByRole("button", { name: "Edit Name, Golf" }));
    await page.getByRole("textbox", { name: "Size" }).fill("vast");
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector<HTMLElement>("[data-scan-done]"))),
    );
    await expect.poll(() => asks()?.textContent ?? "").toContain("small → vast");
    // Seen, said yes to, saved: what is written is what the row says now.
    await yes();
    await userEvent.click(page.elementLocator(await found(saveButton)));
    await expect.poll(() => save.mock.calls).toHaveLength(1);
    expect(save.mock.calls[0]?.[0].map((one) => [one.values.size, one.as])).toEqual([
      ["vast", "update"],
      ["small", undefined],
    ]);
  });

  test("Change on a row said to update asks it again with every answer, and another answer stands", async () => {
    const save = await openUpdates([row("Golf", "large"), row("Hotel", "small")]);
    await yes();
    await expect.element(tick()).toBeChecked();
    await tap("[data-scan-answered-thing] [data-scan-reopen]");
    await expect.poll(() => asks()?.textContent ?? "").toContain("small → large");
    expect(toCheck()).toBe(1);
    await tap("[data-scan-act=change] [data-scan-as=new]");
    await expect.element(page.getByRole("checkbox", { name: "Add Golf, large" })).toBeChecked();
    // And back: what was taken as a new one is asked again too.
    await tap("[data-scan-answered-thing] [data-scan-reopen]");
    await yes();
    await userEvent.click(page.elementLocator(await found(saveButton)));
    await expect.poll(() => save.mock.calls[0]?.[0].map((one) => one.as)).toEqual(["update", undefined]);
  });

  test("a row ticked to be added that becomes an update loses that tick: it is never an update nobody ticked, nor a second entry", async () => {
    const save = await openUpdates([row("Golf", "large"), row("Golf", "tiny"), row("Hotel", "small")]);
    // Two rows named Golf: neither is an update, and the person ticks the first to add it.
    await openOthers();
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
    await openOthers();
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

  test("a row taken as a new one, then renamed to another entry the group has, stands as that entry's update, unticked", async () => {
    await takenThenRenamed();
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector<HTMLElement>("[data-scan-done]"))),
    );
    // "Add as a new one" was said beside Golf, never beside Juliet: no second Juliet, and no update unseen.
    await expect.poll(() => asks()?.textContent ?? "").toMatch(/Juliet is here.*small → large/);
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
    const said = page.getByText(scanText.text.review.updateChanged);
    await expect.element(said).toBeVisible();
    await yes();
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
    await expect.poll(() => asks()?.textContent ?? "").toContain("Juliet is here");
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
          whole: { after: (key) => key === "1late" && <span data-after="">A choice</span> },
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

  test("in each section the rows stand under their kinds, what is said of them is their last line once, and it counts the ticked", async () => {
    await openPage(PAGE);
    const groups = [...document.querySelectorAll<HTMLElement>("[data-scan-group]")];
    expect(
      groups.map((one) => [
        one.dataset.scanGroup,
        ...[...one.querySelectorAll<HTMLElement>("[data-scan-row]")].map((each) => each.dataset.scanRow),
      ]),
    ).toEqual([
      ["2early", "ticked"],
      ["1late", "ticked"],
      ["1late", "unticked"],
    ]);
    expect(groups.map((one) => !!one.lastElementChild?.querySelector("[data-after]"))).toEqual([
      false,
      true,
      false,
    ]);
    await inRow(0).getByRole("checkbox").click();
    await expect.poll(() => groups[0]?.querySelector("h4")?.textContent).toContain("0 ticked");
  });

  test("a choice about a kind's rows stands over their cards, then under Checked while one of them is kept", async () => {
    const at = () => {
      const all = [...document.querySelectorAll("[data-after]")];
      return all.map((one) => (one.closest("[data-scan-part=checked]") ? "checked" : "over"));
    };
    const tap = async (what: string) =>
      userEvent.click(await found(() => document.querySelector<HTMLElement>(`[data-scan-now] [${what}]`)));
    await openPage(["Echo", "Foxtrot"].map((name) => row(name, NOON, { doubt: "unsure" })));
    expect(at()).toEqual(["over"]);
    await tap("data-scan-leave-out");
    await expect.poll(() => document.querySelector("[data-scan-now]")?.textContent).toContain("Foxtrot");
    expect(at()).toEqual(["over"]);
    await tap("data-scan-yes");
    await expect.poll(at).toEqual(["checked"]);
    // Ticked off again, none is kept.
    await userEvent.click(
      await found(() =>
        document.querySelector<HTMLElement>(
          "[data-scan-part=checked] [data-scan-row=ticked] [type=checkbox]",
        ),
      ),
    );
    await expect.poll(at).toEqual([]);
  });

  test("a choice about rows that were all left out stands nowhere", async () => {
    await openPage([row("Echo", NOON, { doubt: "unsure" })]);
    await userEvent.click(
      await found(() => document.querySelector<HTMLElement>("[data-scan-now] [data-scan-leave-out]")),
    );
    await expect.poll(() => document.querySelector("[data-scan-part=checked]")).not.toBeNull();
    expect(document.querySelector("[data-after]")).toBeNull();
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

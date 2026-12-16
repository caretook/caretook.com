import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { fx } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import { realMotion } from "../../../../../test/motion";
import { openOf, openTimeline, rowWith, TIMELINE_URL, world } from "./timelineWorld";

// A row tapped while an edit sheet's exit plays (`useSheetExit`): the first
// sheet's close runs before the second opens, so the second is a sheet of its
// own (Escape and Close reach it) and closing it lands on the timeline, with
// no stale first sheet left in history.

const FIRST = fx.symptom({ name: "First ache", severity: 2 });
const SECOND = fx.symptom({ name: "Second ache", severity: 3 });

const SHEET = () => document.querySelector<HTMLElement>("[role=dialog]");
const NAME = () => document.querySelector<HTMLInputElement>('[role=dialog] input[name="symptomName"]');
const CLOSING = () => document.querySelector("[data-sheet][data-closing]");
const editOf = (name: string) => () => openOf(rowWith(name)!);

/** The edit sheet showing `name`, open and taking input. */
const sheetFor = async (name: string) => {
  await waitUntil(() => NAME()?.value === name && !CLOSING(), `${name}'s sheet, open`);
};

test.each(["Escape", "Close"])(
  "Escape on an edit sheet, then a tap on another row during the exit: the second sheet closes with %s, onto the timeline",
  async (how) => {
    // The exit's real 150 ms, so the tap lands inside it.
    realMotion();
    const device = await openTimeline({ role: "caretaker", fixtures: [...world(), FIRST, SECOND] });
    (await found(editOf("First ache")))!.click();
    await sheetFor("First ache");

    await userEvent.keyboard("{Escape}");
    await waitUntil(() => !!CLOSING(), "the first sheet's exit");
    editOf("Second ache")()!.click();
    await sheetFor("Second ache");
    expect(device.location()).toBe(`${TIMELINE_URL}/${SECOND.id}/edit`);

    if (how === "Escape") await userEvent.keyboard("{Escape}");
    else await userEvent.click(page.getByRole("button", { name: "Close" }));
    await expect.poll(SHEET).toBeNull();
    // Closing goes back: onto the timeline, not the first sheet under it.
    expect(device.location()).toBe(TIMELINE_URL);
  },
);

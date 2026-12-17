import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { fx } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import { realMotion } from "../../../../../test/motion";
import { openOf, openTimeline, rowWith, TIMELINE_URL, world } from "./timelineWorld";

// A row tapped while an edit sheet's exit plays (`useSheetExit`): the first
// sheet's close runs before the second opens, so the second is a sheet of its
// own (Escape and Close reach it) and closing it lands on the timeline, with
// no stale first sheet left in history. The same holds for a tap at the
// exit's very end: just before it (held, but the hold not yet rendered) and
// just after it (the close sent, its navigation still under way).

const FIRST = fx.symptom({ name: "First ache", severity: 2 });
const SECOND = fx.symptom({ name: "Second ache", severity: 3 });

/** The exit's length at the app's real motion (`useSheetExit`'s `exitMs`). */
const EXIT_MS = 150;

const SHEET = () => document.querySelector<HTMLElement>("[role=dialog]");
const NAME = () => document.querySelector<HTMLInputElement>('[role=dialog] input[name="symptomName"]');
const CLOSING = () => document.querySelector("[data-sheet][data-closing]");
const editOf = (name: string) => () => openOf(rowWith(name)!);
const tapSecond = () => editOf("Second ache")()!.click();

/** Escape on the focused sheet, dispatched in place: the exit starts before the next line runs. */
const escapeNow = () =>
  document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

/** The edit sheet showing `name`, open and taking input. */
const sheetFor = (name: string) =>
  waitUntil(() => NAME()?.value === name && !CLOSING(), `${name}'s sheet, open`);

/** The timeline with the first row's edit sheet open. */
const openFirst = async () => {
  const device = await openTimeline({ role: "caretaker", fixtures: [...world(), FIRST, SECOND] });
  (await found(editOf("First ache"))).click();
  await sheetFor("First ache");
  return device;
};

/** The second sheet open over the timeline; closed by `how`, it leaves the timeline, not the first sheet. */
const closesOntoTimeline = async (device: Awaited<ReturnType<typeof openFirst>>, how: string) => {
  await sheetFor("Second ache");
  expect(device.location()).toBe(`${TIMELINE_URL}/${SECOND.id}/edit`);
  if (how === "Escape") await userEvent.keyboard("{Escape}");
  else await userEvent.click(page.getByRole("button", { name: "Close" }));
  await expect.poll(SHEET).toBeNull();
  expect(device.location()).toBe(TIMELINE_URL);
};

// Closed by its Close button: the next two tests.
test("Escape on an edit sheet, then a tap on another row during the exit: the second sheet closes with Escape, onto the timeline", async () => {
  const device = await openFirst();
  escapeNow();
  tapSecond();
  await closesOntoTimeline(device, "Escape");
});

test.each(["before", "after"])(
  "a tap on another row just %s the exit's end: the second sheet opens, and closes onto the timeline",
  async (when) => {
    realMotion();
    const device = await openFirst();
    // The exit's timer, with the tap run in the same task, beside its callback.
    const realTimeout = window.setTimeout.bind(window);
    let tapped = false;
    const timers = vi.spyOn(window, "setTimeout").mockImplementation(((
      callback: (...args: unknown[]) => void,
      ms?: number,
      ...args: unknown[]
    ) =>
      realTimeout(() => {
        const atEnd = ms === EXIT_MS && !tapped;
        tapped ||= atEnd;
        if (atEnd && when === "before") tapSecond();
        callback(...args);
        if (atEnd && when === "after") tapSecond();
      }, ms)) as typeof window.setTimeout);
    try {
      escapeNow();
      await waitUntil(() => tapped, "the exit's end");
    } finally {
      timers.mockRestore();
    }
    await closesOntoTimeline(device, "Close");
  },
);

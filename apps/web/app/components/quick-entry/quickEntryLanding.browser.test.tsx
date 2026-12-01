import type { DeviceRoute } from "../../../test/device";

import { afterEach, describe, expect, test, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import { clearUndo } from "~/lib/medications/passUndo";
import { landingWaits, releaseLanding } from "~/lib/assistant/quickEntryLanding";
import { closeQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { appUrls } from "~/lib/app-shell/appUrls";
import * as entryRoute from "~/routes/app/groups/entry/route";
import { renderWithDevice } from "../../../test/device";
import { found, waitUntil } from "../../../test/found";
import { fx, TEST_GROUP } from "../../../test/fixtures";
import { PROBE } from "../../../test/probe";
import * as timeline from "../../routes/app/groups/timeline/timelineWithBox";
import { JOT } from "./quickEntryCopy";

// A save that opens an entry's page keeps a phone's keyboard up: from the
// tap's handler until the page's empty field has focus, focus is always in a
// text field, through the real box, write, navigation and page. From the
// sheet (its exit animated and not) and from the timeline's own box.

const ALVAREZ = fx.provider({ name: "Dr. Elena Alvarez" });
const LONG = "Slept through the whole afternoon and then asked for soup and some bread";

const PROVIDERS_URL = `/app/groups/${TEST_GROUP.id}/providers`;
const TIMELINE_URL = appUrls.timeline(TEST_GROUP.id);
const ROUTES: DeviceRoute[] = [
  { path: "/app/groups/:groupId/timeline", id: "timeline", module: timeline },
  { path: "/app/groups/:groupId/entries/:entryId", id: "entry", module: entryRoute },
  PROBE,
];

const HIDDEN = () => document.querySelector<HTMLElement>("[data-landing-field]");
const TITLE = () => document.querySelector<HTMLInputElement>("main header input");
const EDITOR = () => document.querySelector<HTMLElement>("main .ProseMirror");
const BOX = () => document.querySelector<HTMLTextAreaElement>("[data-quick-entry] textarea");
const CARDS = () => [...document.querySelectorAll<HTMLElement>("[data-quick-card]")];
const SUBMIT = () => document.querySelector<HTMLButtonElement>("[data-quick-entry] button[type=submit]");
const CARD_BUTTON = () => document.querySelector<HTMLButtonElement>("[data-quick-save-card]");
const EDIT = () => document.querySelector<HTMLButtonElement>('[data-quick-card] button[aria-label^="Edit "]');
const jot = () => page.getByRole("button", { name: JOT, exact: true });

const devtools = () => cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> };
const reduceMotion = (on: boolean) =>
  devtools().send("Emulation.setEmulatedMedia", {
    features: on ? [{ name: "prefers-reduced-motion", value: "reduce" }] : [],
  });

type Place = { place: string; sheet: boolean; reduced: boolean };
const PLACES: Place[] = [
  { place: "the sheet", sheet: true, reduced: false },
  { place: "the sheet, with reduced motion", sheet: true, reduced: true },
  { place: "the timeline's box", sheet: false, reduced: false },
];
type Way = "Enter" | "the button" | "the card";
const WAYS: Way[] = ["Enter", "the button"];
type Device = Awaited<ReturnType<typeof renderWithDevice>>;

/** The box open in this place with `line` typed, its cards reading as `kinds`. */
const typed = async ({ sheet, reduced }: Place, line: string, kinds: string[]) => {
  await reduceMotion(reduced);
  const device = await renderWithDevice({
    route: ROUTES,
    url: sheet ? PROVIDERS_URL : TIMELINE_URL,
    frame: sheet,
    fixtures: [ALVAREZ],
  });
  if (sheet) await userEvent.click(jot());
  const box = await found(BOX);
  await userEvent.fill(box, line);
  await waitUntil(
    () =>
      CARDS()
        .map((c) => c.dataset.quickCard)
        .join() === kinds.join(),
    "the cards",
  );
  return device;
};

/** What an element is, for a recording's failure message; text fields start with "text". */
const nameOf = (el: EventTarget | null) => {
  if (!(el instanceof HTMLElement)) return "nothing";
  if (el === HIDDEN()) return "text: hidden";
  if (el === TITLE()) return "text: title";
  if (el === EDITOR()) return "text: editor";
  if (el === BOX()) return "text: box";
  if (el.isContentEditable || el.matches("textarea, input[type=text]")) return "text: other";
  return el.outerHTML.slice(0, 80);
};

/**
 * Records where focus is from the moment `event`'s handlers (React's too:
 * it listens below the window) have returned: then, at every focus change
 * (and each time focus is left nowhere), and every frame.
 */
const record = (event: "keydown" | "submit" | "click") => {
  const seen: string[] = [];
  let recording = false;
  const look = () => void seen.push(nameOf(document.activeElement));
  const onIn = () => recording && look();
  // Reported after the move: during `focusout` the document's focus is the body's.
  const onOut = (e: FocusEvent) => {
    if (recording && !e.relatedTarget) seen.push("focus left for nothing");
  };
  let frame = 0;
  const onFrame = () => {
    look();
    frame = requestAnimationFrame(onFrame);
  };
  const start = (e: Event) => {
    if (recording || (e instanceof KeyboardEvent && e.key !== "Enter")) return;
    recording = true;
    look();
    frame = requestAnimationFrame(onFrame);
  };
  window.addEventListener(event, start);
  document.addEventListener("focusin", onIn, true);
  document.addEventListener("focusout", onOut, true);
  const stop = () => {
    cancelAnimationFrame(frame);
    window.removeEventListener(event, start);
    document.removeEventListener("focusin", onIn, true);
    document.removeEventListener("focusout", onOut, true);
  };
  stops.push(stop);
  return { seen, stop };
};
const stops: (() => void)[] = [];

const press = async (way: Way) => {
  if (way === "Enter") return userEvent.keyboard("{Enter}");
  await userEvent.click(await found(way === "the card" ? CARD_BUTTON : SUBMIT));
};
const eventOf = (way: Way) => (way === "Enter" ? "keydown" : way === "the card" ? "click" : "submit");

/** Focus goes from the tap to `field`, always in a text field, and stays there. */
const landsIn = async (
  device: Device,
  { seen, stop }: ReturnType<typeof record>,
  field: "title" | "editor",
) => {
  await expect.poll(() => nameOf(document.activeElement)).toBe(`text: ${field}`);
  await found(EDITOR);
  await device.settle();
  await waitUntil(() => !document.querySelector("[data-sheet=overlay]"), "the sheet to go");
  // Past the sheet's own focus return, two frames after it goes.
  for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
  stop();
  expect(seen[0]).toBe("text: hidden");
  expect(seen.filter((at) => !at.startsWith("text: "))).toEqual([]);
  expect(seen.at(-1)).toBe(`text: ${field}`);
  // Never back in the box, and one move from the hidden field.
  expect(seen.filter((at, i) => at !== seen[i - 1])).toEqual(["text: hidden", `text: ${field}`]);
  expect(HIDDEN()).toBeNull();
  expect(landingWaits()).toBe(false);
  expect(device.location()).toContain("/entries/");
};

const LINES = [
  { what: "a short note", line: "n: Went for a walk", kind: "note", field: "editor" },
  { what: "a long note", line: `n: ${LONG}`, kind: "note", field: "title" },
  { what: "a short event", line: "e: Haircut", kind: "event", field: "editor" },
  { what: "a long event", line: `e: ${LONG}`, kind: "event", field: "title" },
  { what: "a provider draft", line: "saw Dr. Alvarez", kind: "event", field: "editor" },
] as const;

afterEach(async () => {
  for (const stop of stops.splice(0)) stop();
  releaseLanding();
  closeQuickEntry();
  clearUndo();
  await reduceMotion(false);
});

describe.each(PLACES)("from $place", (place) => {
  describe.each(WAYS)("by %s", (way) => {
    test.each(LINES)("$what: the empty field, a text field focused throughout", async (it) => {
      const device = await typed(place, it.line, [it.kind]);
      const recording = record(eventOf(way));
      await press(way);
      await landsIn(device, recording, it.field);
    });

    test("a draft with another card: the draft's text, a text field focused throughout", async () => {
      const device = await typed(place, "bp 120/80, saw Dr. Alvarez", ["vital", "event"]);
      const recording = record(eventOf(way));
      await press(way);
      await landsIn(device, recording, "editor");
    });

    test("a refused save leaves focus in the box, its text kept, and no hidden field", async () => {
      const device = await typed(place, "n: Went for a walk", ["note"]);
      // The clock goes back: the card's time is now ahead, which the write refuses.
      vi.setSystemTime(Date.now() - 2 * 3_600_000);
      const recording = record(eventOf(way));
      await press(way);
      await waitUntil(() => CARDS()[0]?.querySelector("[data-quick-blocking]"), "why it was refused");
      await waitUntil(() => !HIDDEN(), "the hidden field to go");
      await device.settle();
      recording.stop();
      expect(recording.seen.filter((at, i) => at !== recording.seen[i - 1])).toEqual([
        "text: hidden",
        "text: box",
      ]);
      expect(document.activeElement).toBe(BOX());
      expect(BOX()?.value).toBe("n: Went for a walk");
      expect(landingWaits()).toBe(false);
    });

    test.skipIf(place.reduced).each([
      { what: "a vital alone", line: "bp 120/80", kinds: ["vital"] },
      { what: "a todo alone", line: "t: call the pharmacy", kinds: ["todo"] },
      { what: "two cards, no draft", line: "bp 120/80, n: Went for a walk", kinds: ["vital", "note"] },
    ])("$what begins no landing, and focus goes where it did", async ({ line, kinds }) => {
      const device = await typed(place, line, kinds);
      const from = device.location();
      const recording = record(eventOf(way));
      await press(way);
      // Saved: the sheet has closed, or the box is empty again.
      await waitUntil(
        () => (place.sheet ? !document.querySelector("[role=dialog]") : BOX()?.value === ""),
        "the save",
      );
      await device.settle();
      const now = () => document.activeElement;
      if (place.sheet) await expect.poll(now).toBe(jot().element());
      else if (way === "Enter") expect(now()).toBe(BOX());
      else await expect.poll(now).toBe(document.body);
      expect(recording.seen.length).toBeGreaterThan(0);
      expect(recording.seen).not.toContain("text: hidden");
      expect(HIDDEN()).toBeNull();
      expect(device.location()).toBe(from);
    });
  });

  // Dispatched, so not even a microtask runs before the look: iOS counts only a focus in the handler itself.
  const TAPS = {
    Enter: () =>
      BOX()?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })),
    "the button": () => SUBMIT()?.click(),
    Edit: () => EDIT()?.click(),
  };
  // Save begins it before it looks at the line; Edit has a path of its own for a draft. Not every line:
  // each test opens a database, and at about 125 in a file Chromium is out of Wasm memory.
  test.skipIf(place.reduced).each([
    { ...LINES[0], tap: "Enter" },
    { ...LINES[0], tap: "the button" },
    { ...LINES[0], tap: "Edit" },
    { ...LINES[4], tap: "Edit" },
  ] as const)(
    "$what by $tap: the hidden field has focus as the handler returns",
    async ({ line, kind, tap, field }) => {
      await typed(place, line, [kind]);
      TAPS[tap]();
      expect(nameOf(document.activeElement)).toBe("text: hidden");
      await expect.poll(() => nameOf(document.activeElement)).toBe(`text: ${field}`);
    },
  );

  test("the card itself saves the same way", async () => {
    const device = await typed(place, "n: Went for a walk", ["note"]);
    const recording = record("click");
    await press("the card");
    await landsIn(device, recording, "editor");
  });

  test.each(LINES)("Edit on $what: the empty field", async (it) => {
    const device = await typed(place, it.line, [it.kind]);
    const recording = record("click");
    await userEvent.click(await found(EDIT));
    await landsIn(device, recording, it.field);
  });

  test("a refused Edit leaves focus in the box and no hidden field", async () => {
    const device = await typed(place, "n: Went for a walk", ["note"]);
    vi.setSystemTime(Date.now() - 2 * 3_600_000);
    await userEvent.click(await found(EDIT));
    await waitUntil(() => CARDS()[0]?.querySelector("[data-quick-blocking]"), "why it was refused");
    await device.settle();
    expect(document.activeElement).toBe(BOX());
    expect(HIDDEN()).toBeNull();
  });
});

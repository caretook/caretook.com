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
import { sheetFits } from "../../../test/sheet";
import * as timeline from "../../routes/app/groups/timeline/timelineWithBox";
import { JOT } from "./quickEntryCopy";

// A save that opens an entry's page keeps a phone's keyboard up: from the
// tap's handler until the page's empty field has focus, focus is always in a
// text field, through the real box, write, navigation and page. From the
// sheet (its exit animated and not) and from the timeline's own box.

const ALVAREZ = fx.provider({ name: "Dr. Elena Alvarez" });
/** A note of yours from before: only your first opens no page. */
const EARLIER = fx.note({ title: "Slept well" });
const LONG = "Slept through the whole afternoon and then asked for soup and some bread";

const PROVIDERS_URL = `/app/groups/${TEST_GROUP.id}/providers`;
const TIMELINE_URL = appUrls.timeline(TEST_GROUP.id);
const ROUTES: DeviceRoute[] = [
  { path: "/app/groups/:groupId/timeline", id: "timeline", module: timeline },
  { path: "/app/groups/:groupId/entries/:entryId", id: "entry", module: entryRoute },
  PROBE,
];

const HIDDEN = () => document.querySelector<HTMLElement>("[data-landing-field]");
const TITLE = () => document.querySelector<HTMLTextAreaElement>("main header textarea");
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
const SHEET: Place = { place: "the sheet", sheet: true, reduced: false };
const REDUCED: Place = { place: "the sheet, with reduced motion", sheet: true, reduced: true };
const TIMELINE: Place = { place: "the timeline's box", sheet: false, reduced: false };
type Way = "Enter" | "the button" | "the card";
type Device = Awaited<ReturnType<typeof renderWithDevice>>;

/** `line` in the open box, its cards reading as `kinds`. */
const type = async (line: string, kinds: readonly string[]) => {
  await userEvent.fill(await found(BOX), line);
  await waitUntil(
    () =>
      CARDS()
        .map((c) => c.dataset.quickCard)
        .join() === kinds.join(),
    "the cards",
  );
};

/** The box open in this place with `line` typed, its cards reading as `kinds`. */
const typed = async (
  { sheet, reduced }: Place,
  line: string,
  kinds: string[],
  fixtures = [ALVAREZ, EARLIER],
) => {
  await reduceMotion(reduced);
  const device = await renderWithDevice({
    route: ROUTES,
    url: sheet ? PROVIDERS_URL : TIMELINE_URL,
    frame: sheet,
    fixtures,
  });
  if (sheet) await userEvent.click(jot());
  await type(line, kinds);
  if (sheet) await sheetFits();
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
 * Records where focus goes from the moment `event` begins: every focus change
 * its handlers make (and each time focus is left nowhere), then where it is
 * once they have returned (React's too: it listens below the window), and
 * every frame. A handler's focus changes are caught as they happen: a write
 * that settles in the microtasks between listeners can move focus on before
 * the window hears the event.
 */
const record = (event: "keydown" | "submit" | "click") => {
  const seen: string[] = [];
  let recording = false;
  let looking = false;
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
  const begin = (e: Event) => {
    if (recording || (e instanceof KeyboardEvent && e.key !== "Enter")) return;
    recording = true;
  };
  const start = () => {
    if (!recording || looking) return;
    looking = true;
    look();
    frame = requestAnimationFrame(onFrame);
  };
  window.addEventListener(event, begin, true);
  window.addEventListener(event, start);
  document.addEventListener("focusin", onIn, true);
  document.addEventListener("focusout", onOut, true);
  const stop = () => {
    cancelAnimationFrame(frame);
    window.removeEventListener(event, begin, true);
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

const NOTE = { what: "a short note", line: "n: Went for a walk", kinds: ["note"], field: "editor" } as const;
const DRAFT = {
  what: "a provider draft",
  line: "saw Dr. Alvarez",
  kinds: ["event"],
  field: "editor",
} as const;

afterEach(async () => {
  for (const stop of stops.splice(0)) stop();
  releaseLanding();
  closeQuickEntry();
  clearUndo();
  await reduceMotion(false);
});

// Each test opens a database (over a second in CI), so each case has one place and
// way, spread over them.
describe("a save that opens a page", () => {
  test.each([
    { ...NOTE, place: SHEET, way: "Enter" },
    { ...NOTE, place: TIMELINE, way: "the button" },
    { ...NOTE, place: REDUCED, way: "Enter" },
    { ...NOTE, place: SHEET, way: "the card" },
    {
      what: "a draft with another card",
      line: "bp 120/80, saw Dr. Alvarez",
      kinds: ["vital", "event"],
      field: "editor",
      place: TIMELINE,
      way: "Enter",
    },
  ] as const)(
    "$what from $place.place by $way: the empty field, a text field focused throughout",
    async ({ line, kinds, field, place, way }) => {
      const device = await typed(place, line, [...kinds]);
      const recording = record(eventOf(way));
      await press(way);
      await landsIn(device, recording, field);
    },
  );

  // A long note in the sheet: its title is the field that a sheet still open over the page takes focus from.
  test("Edit on a long note from the sheet: the empty field, a text field focused throughout", async () => {
    const device = await typed(SHEET, `n: ${LONG}`, ["note"]);
    const recording = record("click");
    await userEvent.click(await found(EDIT));
    await landsIn(device, recording, "title");
  });

  // Dispatched, so not even a microtask runs before the look: iOS counts only a focus in the handler itself.
  const TAPS = {
    Enter: () =>
      BOX()?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })),
    "the button": () => SUBMIT()?.click(),
    Edit: () => EDIT()?.click(),
  };
  // Save begins it before it looks at the line; Edit has a path of its own for a draft.
  test.each([{ ...DRAFT, place: SHEET, tap: "Edit" }] as const)(
    "$what from $place.place by $tap: the hidden field has focus as the handler returns",
    async ({ line, kinds, field, place, tap }) => {
      await typed(place, line, [...kinds]);
      TAPS[tap]();
      expect(nameOf(document.activeElement)).toBe("text: hidden");
      await expect.poll(() => nameOf(document.activeElement)).toBe(`text: ${field}`);
    },
  );
});

describe("a save that opens no page", () => {
  test("your first note from the sheet stays where you are, with Undo; the next opens its page", async () => {
    const device = await typed(SHEET, NOTE.line, ["note"], [ALVAREZ]);
    // The device has said there's no note of yours yet.
    await device.settle();
    const from = device.location();
    const first = record("submit");
    await press("the button");
    await waitUntil(() => !document.querySelector("[data-sheet=overlay]"), "the sheet to go");
    await expect.element(page.getByRole("button", { name: "Undo", exact: true })).toBeVisible();
    await device.settle();
    first.stop();
    expect(first.seen.length).toBeGreaterThan(0);
    expect(first.seen).not.toContain("text: hidden");
    expect(device.location()).toBe(from);
    expect(await device.query("SELECT kind, title FROM timeline_entry WHERE deleted_at IS NULL")).toEqual([
      { kind: "note", title: "Went for a walk" },
    ]);

    await userEvent.click(jot());
    await type("n: Ate a good lunch", ["note"]);
    await sheetFits();
    await device.settle();
    const next = record("submit");
    await press("the button");
    await landsIn(device, next, "editor");
  });

  test("a refused save leaves focus in the box, its text kept, and no hidden field", async () => {
    const device = await typed(TIMELINE, NOTE.line, ["note"]);
    // The clock goes back: the card's time is now ahead, which the write refuses.
    vi.setSystemTime(Date.now() - 2 * 3_600_000);
    const recording = record("submit");
    await press("the button");
    await waitUntil(() => CARDS()[0]?.querySelector("[data-quick-blocking]"), "why it was refused");
    await waitUntil(() => !HIDDEN(), "the hidden field to go");
    await device.settle();
    recording.stop();
    expect(recording.seen.filter((at, i) => at !== recording.seen[i - 1])).toEqual([
      "text: hidden",
      "text: box",
    ]);
    expect(document.activeElement).toBe(BOX());
    expect(BOX()?.value).toBe(NOTE.line);
    expect(landingWaits()).toBe(false);
  });

  test("a refused Edit leaves focus in the box and no hidden field", async () => {
    const device = await typed(SHEET, NOTE.line, ["note"]);
    vi.setSystemTime(Date.now() - 2 * 3_600_000);
    await userEvent.click(await found(EDIT));
    await waitUntil(() => CARDS()[0]?.querySelector("[data-quick-blocking]"), "why it was refused");
    await device.settle();
    expect(document.activeElement).toBe(BOX());
    expect(HIDDEN()).toBeNull();
  });

  test.each([
    { what: "a vital alone", line: "bp 120/80", kinds: ["vital"], place: SHEET, way: "Enter" },
  ] as const)(
    "$what from $place.place by $way begins no landing, and focus goes where it did",
    async ({ line, kinds, place, way }) => {
      const device = await typed(place, line, [...kinds]);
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
    },
  );
});

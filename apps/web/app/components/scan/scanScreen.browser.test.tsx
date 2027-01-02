import type { DisplayKind, ScanListTarget, ScanTarget } from "@caretook/data/domain";
import type { ScanFound, ScreenReader } from "~/lib/scan/scanFound";

import {
  drugNames,
  matchDrug,
  medicationTarget,
  foodNamer,
  nutritionTarget,
  type ScannedNutrition,
  weighLabel,
  weighNutrition,
} from "@caretook/data/domain";
import { scan as scanText } from "@caretook/data/i18n";
import { SCAN_LABELS } from "@caretook/data/scan-labels";
import { FRONT, PLAIN, POWDER } from "@caretook/data/scan-nutrition";
import { useState } from "react";
import { beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup, render } from "vitest-browser-react";
import { applyLanguage } from "../../lib/i18n/language";
import { DEFAULT_STEP, keepLightStep, LIGHT_STEPS } from "../../lib/scan/scanLight";
import { encoded } from "../../../test/encoded";
import { found } from "../../../test/found";
import { scanClock } from "../../../test/scanClock";
import { capture, onPhone, textOf } from "../../../test/standInCapture";
import { ScanScreen } from "./ScanScreen";
import type { GuideKind } from "./ScanStartGuide";

vi.mock("@capacitor/core", () => import("../../../test/standInCapture"));
vi.mock("@capacitor/app", () => import("../../../test/standInCapture"));

// The scan's screen with a made-up target of two fields (it knows no form), and
// a stand-in camera (`capture`).

const LABEL = SCAN_LABELS[0]!;
type Key = "rx" | "count";
const TARGET: ScanTarget<Key, Partial<Record<Key, string>>> = {
  fields: [
    { key: "rx", hint: "The number after Rx" },
    { key: "count", hint: "The number after QTY" },
  ],
  rows: "one",
  read({ lines }) {
    const said = lines.map((line) => line.text).join("\n");
    const values: Partial<Record<Key, string>> = {};
    const [rx, count] = [/Rx# (\d+)/.exec(said)?.[1], /QTY: (\d+)/.exec(said)?.[1]];
    if (rx) values.rx = rx;
    if (count) values.count = count;
    return { values, unsure: [] };
  },
  toDraft: ({ values }) => values,
};

/** The made-up label, the form needing both its fields. */
const NEEDS: typeof TARGET = {
  ...TARGET,
  fields: TARGET.fields.map((field) => ({ ...field, needed: true as const })),
};

/** A made-up page of rows: every line that starts with "Row" is one; two make a page. */
const ROWS: ScanListTarget<"word", string> = {
  fields: [{ key: "word", hint: "" }],
  rows: "many",
  readRows: ({ lines }) =>
    lines
      .filter((line) => line.text.startsWith("Row"))
      .map((line) => ({ reading: { values: { word: line.text }, unsure: [] }, source: line.text })),
  toDraft: ({ values }) => values.word ?? "",
};
const LABEL_WORDS = { label: (key: Key) => (key === "rx" ? "Number" : "Count") };
const labelReader = (target = TARGET): ScreenReader<"label" | "rows"> => ({
  kind: "label",
  target,
  weigh: (text) => Object.keys(target.read(text).values).length,
  words: LABEL_WORDS,
});
const rowsReader: ScreenReader<"label" | "rows"> = {
  kind: "rows",
  target: ROWS,
  weigh: (text) => (ROWS.readRows(text).length > 1 ? 10 : 0),
};
const PAGE = { lines: [{ text: "Row one" }, { text: "Row two" }, { text: "Rx# 6104427" }] };

const open = async (
  platform: "ios" | "android" = "ios",
  target = TARGET,
  readers: readonly ScreenReader<"label" | "rows">[] = [labelReader(target)],
  takesWords = false,
  loading = false,
) => {
  onPhone(platform);
  const onDone = vi.fn<(found: ScanFound<"label" | "rows">) => void>();
  const onCancel = vi.fn();
  const screen = (waits: boolean) => (
    <ScanScreen
      readers={readers}
      words={{
        title: "Scan it",
        sheet: "Add it from text",
        how: "Hold it still.",
        howStill: "Take a photo of it.",
        nothing: "Nothing to read here.",
        loading: "Getting ready.",
      }}
      takesWords={takesWords}
      loading={waits}
      onDone={onDone}
      onCancel={onCancel}
    />
  );
  const { rerender } = await render(screen(loading));
  await expect.poll(capture.hearsApp).toBe(true);
  /** What the readers read with is here. */
  const loaded = () => rerender(screen(false));
  /** What each hand-over held: its readings, without the words. */
  const handed = () => onDone.mock.calls.map(([found]) => found.readings);
  const drafts = () =>
    handed().map((readings) => readings.map((one) => (one.rows === "one" ? one.draft : one.found.length)));
  return { onDone, onCancel, handed, drafts, loaded };
};
const ticked = () => [...document.querySelectorAll('[data-scan-field="read"]')].map((row) => row.textContent);
const alert = () => document.querySelector('[role="alert"]')?.textContent;
const cue = () => document.querySelector("[data-scan-cue]")?.getAttribute("data-scan-cue");
const button = (name: string) => page.getByRole("button", { name });
/** The row's one primary: the last button, at the bottom right. */
const primary = () => {
  const all = [...document.querySelectorAll<HTMLElement>("[data-scan-ways] button")];
  expect(document.querySelectorAll(".btn-primary")).toHaveLength(1);
  expect(all.at(-1)?.dataset.scanPrimary).toBe("");
  return all.at(-1)?.dataset.scanWay;
};
const pick = (file: File, way = "[data-scan-file]") => {
  const input = document.querySelector<HTMLInputElement>(way)!;
  const files = new DataTransfer();
  files.items.add(file);
  input.files = files.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
};
const photo = () => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 40;
  canvas.getContext("2d")!.fillRect(0, 0, 40, 40);
  return new File([encoded(canvas)], "photo.png", { type: "image/png" });
};
const pdf = () => new File(["%PDF-1.4\n%%EOF"], "sheet.pdf", { type: "application/pdf" });
/** The page hidden, as it is while the app is away, and shown again. */
const hide = () => {
  Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
  onTestFinished(() => void Reflect.deleteProperty(document, "visibilityState"));
  document.dispatchEvent(new Event("visibilitychange"));
};
const show = () => {
  Reflect.deleteProperty(document, "visibilityState");
  document.dispatchEvent(new Event("visibilitychange"));
};
/** By the scan's own clock: long past where a read would have shown (they come every 200 ms of it). */
const NOTHING_MS = 4000;
const forgetNotice = () => localStorage.removeItem("caretook.readerNotice");
let clock: ReturnType<typeof scanClock>;
beforeEach(() => {
  clock = scanClock();
  capture.reset();
  forgetNotice();
  onTestFinished(forgetNotice);
});

describe("the camera", () => {
  test("starts where the screen shows it, shows its fields and its line at once, ticks what it reads, and Done hands over only that", async () => {
    const { drafts } = await open();
    await expect.poll(() => capture.running).toBe(true);
    expect(capture.starts).toBe(1);
    // The camera shows behind the page where it is told at its start: told before the screen is open, it has no
    // place, and the first scan after the app starts showed nothing (the user, 2026-12-23).
    const shown = document.querySelector("[data-scan-screen] > div > div")!.getBoundingClientRect();
    expect(shown.height).toBeGreaterThan(100);
    expect(capture.windows[0]).toEqual({ x: shown.x, y: shown.y, width: shown.width, height: shown.height });
    // An iPhone's reader is its own: Google's is never spoken of.
    expect(document.body.textContent).not.toContain("Google");
    await expect.element(page.getByText("Hold it still.")).toBeVisible();
    await expect.element(page.getByText("Number")).toBeVisible();
    expect(ticked()).toEqual([]);
    await expect.element(page.getByRole("status")).toHaveTextContent("Looking for words…");

    capture.show({ lines: LABEL.lines.filter((line) => !line.text.startsWith("QTY")) });
    await expect.poll(ticked).toEqual(["Number: read6104427"]);
    expect(document.querySelectorAll("[data-scan-line]").length).toBe(LABEL.lines.length - 1);
    await expect.element(page.getByRole("status")).toHaveTextContent("1 field read");
    await button("Done").click();
    await expect.poll(drafts).toEqual([[{ rx: "6104427" }]]);
    // The phone's model was asked only for what was still empty.
    expect(capture.asked.flat().map((field) => field.key)).toEqual(["count"]);
  });

  test("a label's row holds until it is done with, the app switcher opened and shut too, and Cancel hands over nothing", async () => {
    const { onDone, onCancel } = await open();
    await expect.poll(() => capture.running).toBe(true);
    capture.show(LABEL);
    await expect.poll(() => ticked().length).toBe(2);
    capture.active();
    for (let frame = 0; frame < 3; frame++) await new Promise(requestAnimationFrame);
    expect(ticked().length).toBe(2);
    expect(capture.starts).toBe(1);
    // The bottle turned away: Done stays where it is, and nothing else is offered beside it.
    capture.show();
    expect(primary()).toBe("done");
    await button("Cancel").click();
    expect(onCancel).toHaveBeenCalledOnce();
    expect(onDone).not.toHaveBeenCalled();
  });

  // The user, 2026-12-26: "when the phone unlocks on the scanner screen the camera is black and nothing will work
  // until i cancel and reopen the scanner". `lost`: the phone slept before the page was told.
  test("leaving the app forgets what was read, and the camera starts again by itself, time after time, told before the phone slept or not", async () => {
    const { drafts } = await open();
    await expect.poll(() => capture.running).toBe(true);
    for (const [time, lost] of [false, false, true, true].entries()) {
      capture.show(LABEL);
      await expect.poll(() => ticked().length).toBe(2);
      capture.leave({ lost });
      if (!lost) await expect.poll(ticked).toEqual([]);
      // Nothing starts while the app is away.
      expect(capture.starts).toBe(time + 1);
      capture.back();
      await expect.poll(() => capture.starts).toBe(time + 2);
      await expect.poll(() => capture.running).toBe(true);
      await expect.element(page.getByRole("status")).toHaveTextContent("Looking for words…");
      expect(ticked()).toEqual([]);
    }
    capture.show(LABEL);
    await expect.poll(() => ticked().length).toBe(2);
    await button("Done").click();
    await expect.poll(drafts).toEqual([[{ rx: "6104427", count: "30" }]]);
    expect(capture.starts).toBe(5);
  });

  test("a camera the lock ended as failed starts again too, and one that can't says so with Start over", async () => {
    await open();
    await expect.poll(() => capture.running).toBe(true);
    const band = () => document.querySelector("[data-scan-band]");
    expect(band()).not.toBeNull();
    capture.end("failed");
    capture.leave();
    capture.back();
    await expect.poll(() => capture.running).toBe(true);
    expect(alert()).toBeUndefined();

    capture.refuses = "failed";
    capture.leave();
    capture.back();
    await expect.poll(alert).toContain("The camera stopped.");
    // No camera, so no word of how to hold it over where its picture was: the line under says what happened.
    expect(band()).toBeNull();
    capture.refuses = null;
    await button("Start over").click();
    await expect.poll(() => capture.running).toBe(true);
    await expect.poll(band).not.toBeNull();
  });

  test("a photo asked for as the phone locks is dropped, and the next tap is the live camera's", async () => {
    const bytes = new Uint8Array(await photo().arrayBuffer());
    capture.photo = btoa(String.fromCharCode(...bytes));
    await open("ios", TARGET, [labelReader(), rowsReader]);
    await expect.element(button("Take Photo")).toBeEnabled();
    await expect.poll(() => capture.running).toBe(true);
    const own = vi.spyOn(document.querySelector<HTMLInputElement>("[data-scan-photo]")!, "click");
    own.mockImplementation(() => {});
    let come = () => {};
    capture.photoWait = new Promise<void>((done) => (come = done));
    await button("Take Photo").click();
    await expect.poll(() => capture.photos).toBe(1);
    capture.leave();
    capture.back();
    await expect.poll(() => capture.starts).toBe(2);
    come();
    await expect.poll(() => capture.photosGiven).toBe(1);
    capture.photoWait = null;
    await expect.element(button("Take Photo")).toBeEnabled();
    await button("Take Photo").click();
    await expect.poll(() => capture.photos).toBe(2);
    // Only the second photo is read, and the phone's own camera opened for neither.
    await expect.poll(() => capture.read).toEqual(["picture"]);
    expect(own).not.toHaveBeenCalled();
  });

  test("a photo being read as the phone locks is forgotten, and the camera runs again", async () => {
    const { onDone } = await open("ios", TARGET, [labelReader(), rowsReader]);
    await expect.poll(() => capture.running).toBe(true);
    let come = () => {};
    capture.readWait = new Promise<void>((done) => (come = done));
    capture.still = { ...textOf(PAGE), pages: 1, pagesRead: 1 };
    pick(photo());
    await expect.poll(() => capture.read).toEqual(["picture"]);
    hide();
    capture.leave();
    show();
    capture.back();
    await expect.poll(() => capture.running).toBe(true);
    come();
    capture.show(LABEL);
    await expect.poll(() => ticked().length).toBe(2);
    expect(onDone).not.toHaveBeenCalled();
    expect(page.getByText(/^The scan stopped/).query()).toBeNull();
  });

  test("a refused camera says so, with the way to the phone's settings, and offers a file, not a photo, after a file that gave nothing too", async () => {
    capture.refuses = "cameraDenied";
    await open();
    await expect.poll(alert).toContain("Caretook can't use the camera.");
    expect(button("Open settings").element().getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await button("Open settings").click();
    expect(capture.settingsOpened).toBe(1);

    // No photo is offered: a file is the primary, and stays it after a file that gave nothing.
    await expect.poll(primary).toBe("file");
    expect(button("Take Photo").query()).toBeNull();
    capture.still = { ...textOf(), pages: 1, pagesRead: 1 };
    pick(pdf());
    await expect.poll(alert).toContain("No words found in that file.");
    expect(primary()).toBe("file");
    expect(button("Take Photo").query()).toBeNull();
  });

  test("Start over asks for the camera again after it failed to start", async () => {
    capture.refuses = "cameraDenied";
    await open();
    await expect.poll(alert).toContain("Caretook can't use the camera.");
    // Allowed in the phone's settings meanwhile.
    capture.refuses = null;
    await button("Start over").click();
    await expect.poll(() => capture.running).toBe(true);
    expect(capture.starts).toBe(2);
  });

  test("Done while the readings differ keeps the field's first value: the model isn't asked for it", async () => {
    let reads = 0;
    const { drafts } = await open("ios", {
      ...TARGET,
      read: () => ({ values: { rx: reads++ % 2 ? "6104427" : "6104421" }, unsure: [] }),
    });
    capture.sort = () => Promise.resolve({ values: { rx: "6104427", count: "30" } });
    await expect.poll(() => capture.running).toBe(true);
    // The label is in view for a few reads (its own look at the view is one of them), and no more: read on, the
    // scan would settle on a value before Done.
    const before = reads;
    clock.eachRead(() => (reads - before > 3 ? false : undefined));
    capture.show(LABEL);
    await expect.poll(() => reads - before).toBeGreaterThan(3);
    await button("Done").click();
    await expect.poll(drafts).toEqual([[{ count: "30", rx: "6104421" }]]);
    expect(capture.asked.flat().map(({ key }) => key)).toEqual(["count"]);
  });

  test("ten read fields fit without scrolling on a short phone, and the camera keeps room for a label", async () => {
    await page.viewport(375, 667);
    onPhone("ios");
    const keys = Array.from({ length: 10 }, (_, i) => `f${i}`);
    const values = Object.fromEntries(
      keys.map((key) => [key, "Take 1 tablet by mouth twice daily with food"]),
    );
    await render(
      <ScanScreen
        readers={[
          {
            kind: "label",
            target: {
              fields: keys.map((key) => ({ key, hint: "", needed: true as const })),
              rows: "one",
              read: () => ({ values, unsure: [] }),
              toDraft: () => ({}),
            },
            weigh: () => 1,
            words: { label: (key: string) => key },
          },
        ]}
        words={{
          title: "Scan it",
          sheet: "Add it from text",
          how: "Hold it still.",
          nothing: "Nothing to read here.",
        }}
        onDone={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    await expect.poll(() => capture.running).toBe(true);
    capture.show(LABEL);
    await expect.poll(() => ticked().length).toBe(10);
    // Once the scan is over: while it runs the picture is big, and they scroll under it.
    await expect.poll(() => document.querySelector("[data-scan-size=small]")).not.toBeNull();
    const list = document.querySelector("[data-scan-fields]")!.closest<HTMLElement>(".overflow-y-auto")!;
    await expect.poll(() => list.clientHeight).toBeGreaterThanOrEqual(list.scrollHeight);
    expect(list.scrollHeight).toBeLessThanOrEqual(list.clientHeight);
    const camera = document.querySelector("[data-scan-size]")!;
    expect(camera.clientHeight).toBeGreaterThanOrEqual(200);
  });

  test("a slow model leaves the rest as read, and Escape cancels only the scan", async () => {
    const { drafts, onCancel } = await open();
    await expect.poll(() => capture.running).toBe(true);
    capture.show({ lines: LABEL.lines.slice(0, 4) });
    await expect.poll(() => ticked().length).toBe(1);
    let late = (_: { failed: string }) => {};
    capture.sort = () => new Promise((resolve) => (late = resolve));
    await button("Done").click();
    await expect.element(page.getByRole("status")).toHaveTextContent("Filling in the form…");
    late({ failed: "timeout" });
    await expect.poll(drafts).toEqual([[{ rx: "6104427" }]]);
    await userEvent.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalledOnce();
  });
});

describe("the cue to turn it on", () => {
  const NUMBER_ONLY = { lines: LABEL.lines.filter((line) => !line.text.startsWith("QTY")) };

  test("Start over empties what was read while the camera runs, and reads on from what is in view; no cue where no field is needed", async () => {
    const { drafts } = await open();
    await expect.poll(() => capture.running).toBe(true);
    // Nothing read, nothing to empty.
    expect(button("Start over").query()).toBeNull();
    capture.show(LABEL);
    await expect.poll(() => ticked().length).toBe(2);
    // No cue for a target that needs no field.
    expect(cue()).toBe("");
    // Another thing in view, which says one of the two: the other one's value goes with Start over.
    capture.show(NUMBER_ONLY);
    const boxes = () => document.querySelectorAll("[data-scan-line]").length;
    await expect.poll(boxes).toBe(NUMBER_ONLY.lines.length);
    // They end where the band begins, whose words nothing shows through.
    const room = document.querySelector("[data-scan-line]")!.parentElement!.getBoundingClientRect();
    const band = document.querySelector("[data-scan-band]")!.getBoundingClientRect();
    expect(room.height).toBeGreaterThan(0);
    expect(Math.abs(room.bottom - band.top)).toBeLessThan(1);
    // The outline keeps all of that room too.
    const outline = document.querySelector("[data-scan-outline]")!.parentElement!.getBoundingClientRect();
    expect(outline.height).toBe(room.height);
    await button("Start over").click();
    await expect.poll(() => ticked().length).toBe(1);
    // Held still the camera says nothing more, and the boxes stand over its lines all the same.
    expect(boxes()).toBe(NUMBER_ONLY.lines.length);
    expect(capture.starts).toBe(1);
    await button("Done").click();
    await expect.poll(drafts).toEqual([[{ rx: "6104427" }]]);
  });
  // A stand-in clock: the cue waits seconds of the scanner's own time (`performance.now`), which each look at
  // it here moves on by one, so no test waits them out.
  let ahead = 0;
  beforeEach(() => {
    ahead = 0;
    const real = performance.now.bind(performance);
    const clock = vi.spyOn(performance, "now").mockImplementation(() => real() + ahead);
    onTestFinished(() => clock.mockRestore());
  });
  const later = () => ((ahead += 1000), cue());

  test("words in view that nothing places bring the kinds to pick from, and a tap wins", async () => {
    await open("ios", TARGET, [labelReader(), rowsReader]);
    await expect.poll(() => capture.running).toBe(true);
    const kinds = () => document.querySelector("[data-scan-kinds]");
    // A second of reads, then none until the page was looked at: a slow frame can't run on to the kinds.
    let made = 0;
    let holding = true;
    clock.eachRead(() => (holding && made >= 5 ? false : void made++));
    // Words, and nothing of a label or a page among them.
    capture.show({ lines: [{ text: "Some other words standing here" }] });
    await expect.poll(() => made).toBe(5);
    await new Promise(requestAnimationFrame);
    expect(kinds()).toBeNull();
    holding = false;
    await expect.poll(() => ((ahead += 1000), kinds())).not.toBeNull();
    // Neither is ticked: nobody knows.
    expect(document.querySelector('input[name="scan-kind"]:checked')).toBeNull();
    document.querySelector<HTMLInputElement>('input[name="scan-kind"][value="label"]')!.click();
    await expect.poll(() => document.querySelector("[data-scan-kind]")?.textContent).toBe("Label");
    expect(kinds()).toBeNull();
    // Its fields show, and what comes into view is read into them.
    capture.show({ lines: [{ text: "Some other words standing here" }, { text: "Rx# 6104427" }] });
    await expect.poll(ticked).toEqual(["Number: read6104427"]);
  });

  test("comes while a needed field stays empty, never holds Done back, and gives way to enough", async () => {
    const { drafts } = await open("ios", NEEDS);
    await expect.poll(() => capture.running).toBe(true);
    // The outline says how far to hold it, from the start and while it reads.
    const outline = () => document.querySelector("[data-scan-outline]");
    await expect.poll(outline).not.toBeNull();
    capture.show(NUMBER_ONLY);
    await expect.poll(() => ticked().length).toBe(1);
    expect(cue()).toBe("");
    expect(outline()).not.toBeNull();
    // Nothing more comes: it says not all is read, and reads on with no tap (the user, a first bottle: "It jammed
    // up on first scan here").
    await expect.poll(later).toBe("missing");
    // By its name, as the row under it says it.
    expect(document.querySelector("[data-scan-band] [aria-live]")?.textContent).toBe(
      "Turn it to read: Count",
    );
    expect(capture.held).toBe(false);
    expect(document.querySelector("[data-scan-resting]")).toBeNull();
    expect(document.querySelector("[data-scan-on]")).toBeNull();
    await expect.element(button("Done")).toBeEnabled();

    // The picture shows no words for a while (held too close, it blurs): it says to hold it farther away.
    capture.show({ lines: [] });
    await expect.poll(later).toBe("far");
    expect(capture.held).toBe(false);

    // The rest comes into view: it goes in by itself, and it is enough, the picture held.
    capture.show(LABEL);
    await expect.poll(later).toBe("enough");
    await expect.poll(() => capture.held).toBe(true);
    // Stopped, the outline has gone: there is nothing left to aim.
    expect(outline()).toBeNull();

    // A new scan may say it again.
    capture.end("failed");
    await button("Start over").click();
    await expect.poll(ticked).toEqual([]);
    await expect.poll(() => capture.running).toBe(true);
    capture.show(NUMBER_ONLY);
    await expect.poll(later).toBe("missing");
    await button("Done").click();
    await expect.poll(drafts).toEqual([[{ rx: "6104427" }]]);
  });

  // A "?" that comes and goes while the bottle turns reads as a fault: on the user's own scans most went by
  // themselves before the scan said to stop (part 41).
  test("a value in doubt is still being read while the camera runs, and is asked about once the scan says to stop", async () => {
    const DOUBTED: typeof TARGET = {
      ...NEEDS,
      read: (text) => {
        const reading = TARGET.read(text);
        return { ...reading, doubt: reading.values.rx ? ["rx"] : [] };
      },
    };
    const states = () =>
      [...document.querySelectorAll("[data-scan-field]")].map((row) => row.getAttribute("data-scan-field"));
    await open("ios", DOUBTED);
    await expect.poll(() => capture.running).toBe(true);
    capture.show(NUMBER_ONLY);
    await expect.poll(states).toEqual(["reading", "waiting"]);
    // Told that not all is read, it reads on: the doubt is still not settled (B-3903).
    await expect.poll(later).toBe("missing");
    expect(states()).toEqual(["reading", "waiting"]);

    capture.show(LABEL);
    await expect.poll(later).toBe("check");
    await expect.poll(states).toEqual(["doubt", "read"]);
    // It says to tap Done and reads on: a longer look may settle it (B-4040).
    expect(capture.held).toBe(false);
    // The same mark every check and the form draw, in the tick's place.
    expect(document.querySelector('[data-scan-field="doubt"] [data-doubt-mark="compact"]')).not.toBeNull();
    expect(document.querySelector('[data-scan-field="read"] [data-doubt-mark]')).toBeNull();
  });

  // "enough" had another row's words joined onto a value that was right (B-3624).
  test("enough buzzes and the scan reads no more: what comes into view after changes nothing Done hands over", async () => {
    let count = "30";
    const { drafts } = await open("ios", {
      ...NEEDS,
      read: () => ({ values: { rx: "6104427", count }, unsure: [] }),
    });
    await expect.poll(() => capture.running).toBe(true);
    capture.show(LABEL);
    await expect.poll(later).toBe("enough");
    expect(capture.buzzes).toBe(1);
    await expect.poll(() => capture.held).toBe(true);
    // The phone locked and unlocked over a held picture: the next camera reads on, and the hold went with the
    // last one.
    capture.leave();
    capture.back();
    await expect.poll(() => capture.starts).toBe(2);
    await expect.poll(() => capture.running).toBe(true);
    expect(document.querySelector("[data-scan-resting]")).toBeNull();
    expect(alert()).toBeUndefined();
    capture.show(LABEL);
    await expect.poll(later).toBe("enough");
    await expect.poll(() => capture.held).toBe(true);
    // The picture is held and dimmed, with no box drawn on it.
    expect(document.querySelector("[data-scan-resting]")).not.toBeNull();
    expect(document.querySelector("[data-scan-line]")).toBeNull();

    count = "30 NO REFILLS";
    capture.show(LABEL);
    await button("Done").click();
    await expect.poll(drafts).toEqual([[{ rx: "6104427", count: "30" }]]);
  });

  test("Keep scanning reads on from what it has, says to turn, and stops again over a new value", async () => {
    let count = "30";
    await open("ios", { ...NEEDS, read: () => ({ values: { rx: "6104427", count }, unsure: [] }) });
    await expect.poll(() => capture.running).toBe(true);
    capture.show(LABEL);
    await expect.poll(later).toBe("enough");

    await button("Keep scanning").click();
    await expect.poll(() => capture.held).toBe(false);
    expect(document.querySelector("[data-scan-resting]")).toBeNull();
    expect(cue()).toBe("turn");
    // What it had read stays.
    expect(ticked()).toHaveLength(2);
    // The same values again are nothing to stop for at once.
    capture.show(LABEL);
    expect(cue()).toBe("turn");

    count = "90";
    await expect.poll(later).toBe("enough");
    expect(capture.buzzes).toBe(2);
    await expect.poll(() => capture.held).toBe(true);
  });

  const lightOn = () => document.querySelector("[data-scan-light]")?.getAttribute("aria-pressed") === "true";
  /** The light isn't settled till the test says so. */
  const holdLight = () => {
    let settle = () => {};
    capture.settleWait = new Promise<void>((done) => (settle = done));
    return () => settle();
  };

  // The user, 2026-12-29: "we should see a word to scan. turn the light on and THEN start the actual scan".
  test.each([{ dark: true }, { dark: false }])(
    "nothing is read before the light is settled; the scan starts then, with what is in view (dark: $dark)",
    async ({ dark }) => {
      capture.dark = dark;
      const settle = holdLight();
      await open("ios", NEEDS);
      await expect.poll(() => capture.running).toBe(true);
      capture.show(LABEL);
      // Longer than several reads take: none is made.
      await clock.passes(NOTHING_MS);
      expect([ticked(), cue()]).toEqual([[], ""]);
      settle();
      await expect.poll(() => ticked().length).toBe(2);
      expect([capture.light, lightOn()]).toEqual([dark, dark]);
    },
  );

  test("the light goes out as the scan ends, its button with it; Keep scanning brings it back over what was read, another kind picked the picture too", async () => {
    await open("ios", NEEDS, [labelReader(NEEDS), rowsReader]);
    await expect.poll(lightOn).toBe(true);
    capture.show(LABEL);
    await expect.poll(() => capture.held).toBe(true);
    expect(capture.light).toBe(false);
    await expect.poll(() => button("Light").elements()).toEqual([]);
    await button("Keep scanning").click();
    await expect.poll(lightOn).toBe(true);
    expect(ticked()).toHaveLength(2);

    // Over again, and another kind picked.
    capture.show(LABEL);
    await expect.poll(() => [capture.held, lightOn()]).toEqual([true, false]);
    await button("Change").click();
    await page.getByRole("radio", { name: "List or report" }).click();
    await expect.poll(() => [capture.held, lightOn()]).toEqual([false, true]);
    expect(document.querySelector("[data-scan-size=big]")).not.toBeNull();
  });

  test("Keep scanning reads nothing until its light is back, then what is in view by it", async () => {
    const read = vi.fn((text: Parameters<typeof NEEDS.read>[0]) => NEEDS.read(text));
    await open("ios", { ...NEEDS, read });
    await expect.poll(lightOn).toBe(true);
    capture.show(LABEL);
    await expect.poll(() => capture.held).toBe(true);
    let lit = () => {};
    capture.resumeWait = new Promise<void>((done) => (lit = done));
    await button("Keep scanning").click();
    await expect.poll(() => capture.held).toBe(false);
    read.mockClear();
    // Another view than the one before the rest: only the lit camera saw this row.
    const LIT = "Kept from the light";
    capture.show({ lines: [...LABEL.lines, { text: LIT }] });
    // Longer than several reads take: none is made, of the view before the rest either.
    await clock.passes(NOTHING_MS);
    expect(read).not.toHaveBeenCalled();
    lit();
    await expect.poll(() => capture.held).toBe(true);
    const reads = read.mock.calls.map(([{ lines }]) => lines.some(({ text }) => text === LIT));
    expect(reads).toContain(true);
    expect(capture.buzzes).toBe(2);
  });

  // Settings, Display: how dark it must be. A tap on the button still wins for its scan.
  test("the scan asks by the limit that is set, and with Never the light comes on by a tap alone", async () => {
    const step = (at: (typeof LIGHT_STEPS)[number]) => keepLightStep(LIGHT_STEPS.indexOf(at));
    onTestFinished(() => keepLightStep(DEFAULT_STEP));
    step(4);
    await open("ios", NEEDS);
    await expect.poll(lightOn).toBe(true);
    expect(capture.darkBelow).toBe(4);
    await button("Cancel").click();
    await cleanup();
    capture.reset();

    step("never");
    await open("ios", NEEDS);
    await expect.poll(() => capture.running).toBe(true);
    capture.show(NUMBER_ONLY);
    await expect.poll(() => ticked().length).toBe(1);
    expect(capture.light).toBe(false);
    await button("Light").click();
    await expect.poll(lightOn).toBe(true);
  });

  // Decided (B-4681): with the light on nobody can tell how dark it is, so only a scan's end has it weighed anew.
  test("Start over in mid-scan leaves the light on; after the scan's end it is weighed anew", async () => {
    await open("ios", NEEDS);
    await expect.poll(lightOn).toBe(true);
    capture.dark = false;
    capture.show(NUMBER_ONLY);
    await expect.poll(() => ticked().length).toBe(1);
    capture.show();
    await button("Start over").click();
    await expect.poll(ticked).toEqual([]);
    // It reads again: the light was settled before that.
    capture.show(NUMBER_ONLY);
    await expect.poll(() => ticked().length).toBe(1);
    expect([capture.light, lightOn()]).toEqual([true, true]);
    capture.show(LABEL);
    await expect.poll(() => capture.held).toBe(true);
    capture.show();
    await button("Start over").click();
    capture.show(NUMBER_ONLY);
    await expect.poll(() => ticked().length).toBe(1);
    expect([capture.light, lightOn()]).toEqual([false, false]);
  });

  test("turned off by a tap it stays off, clearing nothing, through Start over and a lock, till the scanner closes", async () => {
    localStorage.setItem("caretook:scan-light", "off");
    await open("ios", NEEDS);
    // What an app before this one kept counts for nothing, and is gone.
    await expect.poll(lightOn).toBe(true);
    expect(localStorage.getItem("caretook:scan-light")).toBeNull();
    capture.show(NUMBER_ONLY);
    await expect.poll(() => ticked().length).toBe(1);
    await button("Light").click();
    await expect.poll(lightOn).toBe(false);
    expect(ticked()).toHaveLength(1);
    capture.show(LABEL);
    await expect.poll(() => capture.held).toBe(true);
    await button("Start over").click();
    await expect.poll(() => capture.held).toBe(false);
    capture.leave();
    capture.back();
    await expect.poll(() => [capture.starts, capture.running]).toEqual([2, true]);
    capture.show(NUMBER_ONLY);
    await expect.poll(() => ticked().length).toBe(1);
    expect([capture.light, lightOn(), localStorage.getItem("caretook:scan-light")]).toEqual([
      false,
      false,
      null,
    ]);
  });

  test("tapped on in mid-scan it starts the scan over; the same light back by itself clears nothing", async () => {
    capture.dark = false;
    await open("ios", NEEDS);
    await expect.poll(() => capture.running).toBe(true);
    capture.show(NUMBER_ONLY);
    await expect.poll(() => ticked().length).toBe(1);
    // Out of view: what is read again could only be what is seen from here.
    capture.show();
    await button("Light").click();
    await expect.poll(lightOn).toBe(true);
    await expect.poll(ticked).toEqual([]);
    capture.show(NUMBER_ONLY);
    await expect.poll(() => ticked().length).toBe(1);
    capture.show();
    capture.relight();
    await expect.poll(lightOn).toBe(true);
    await clock.passes(NOTHING_MS);
    expect(ticked()).toHaveLength(1);
    // The phone locked and back: a new start of the camera, and the tap still holds, however bright it is.
    capture.leave();
    capture.back();
    await expect.poll(() => [capture.starts, capture.light, lightOn()]).toEqual([2, true, true]);
  });

  test("what was seen before the light is dropped: only what the lit camera says is read", async () => {
    const settle = holdLight();
    capture.silent = true;
    await open("ios", NEEDS);
    await expect.poll(() => capture.running).toBe(true);
    capture.show(LABEL);
    settle();
    await expect.poll(lightOn).toBe(true);
    await clock.passes(NOTHING_MS);
    expect(ticked()).toEqual([]);
    capture.show(LABEL);
    await expect.poll(() => ticked().length).toBe(2);
  });

  // The user, 2026-12-29: "picture stays big until "done" or "read all i can read" and then shrinks smoothly".
  test.each([
    { high: 812, sorts: false },
    { high: 667, sorts: true },
  ])(
    "the picture is big for the whole scan, small once it is over and big again on Keep scanning and on Start over, the camera never moved ($high, sorts: $sorts)",
    async ({ high, sorts }) => {
      await page.viewport(375, high);
      await open("ios", NEEDS, [labelReader(NEEDS), ...(sorts ? [rowsReader] : [])]);
      const tall = () =>
        Math.round(document.querySelector("[data-scan-size]")?.getBoundingClientRect().height ?? 0);
      await expect.poll(() => capture.running).toBe(true);
      const big = tall();
      capture.show(NUMBER_ONLY);
      await expect.poll(() => ticked().length).toBe(1);
      expect(tall()).toBe(big);
      for (const on of ["Keep scanning", "Start over"]) {
        capture.show(LABEL);
        await expect.poll(() => capture.held).toBe(true);
        await expect.poll(tall).toBeLessThan(big);
        await button(on).click();
        await expect.poll(tall).toBe(big);
      }
      expect(capture.windows.map(({ height }) => Math.round(height))).toEqual([big]);
    },
  );

  test("an Android phone has its light and the button; one with no light shows none, and scans", async () => {
    await open("android", NEEDS);
    await button("Start scanning").click();
    await expect.poll(lightOn).toBe(true);
    await cleanup();
    capture.reset();
    capture.hasLight = false;
    await open("android", NEEDS);
    await expect.poll(() => capture.running).toBe(true);
    capture.show(LABEL);
    await expect.poll(() => capture.held).toBe(true);
    expect([capture.light, button("Light").elements().length]).toEqual([false, 0]);
  });

  test("a light that can't come on holds no scan back, and a tap on it clears nothing", async () => {
    capture.lights = false;
    await open("ios", NEEDS);
    await expect.poll(() => capture.running).toBe(true);
    capture.show(NUMBER_ONLY);
    await expect.poll(() => ticked().length).toBe(1);
    capture.show();
    await button("Light").click();
    await clock.passes(NOTHING_MS);
    expect([lightOn(), ticked().length]).toEqual([false, 1]);
  });

  test("Start over stands beside Keep scanning once the scan has stopped, and lets the camera run on from nothing", async () => {
    await open("ios", NEEDS);
    await expect.poll(() => capture.running).toBe(true);
    capture.show(LABEL);
    await expect.poll(later).toBe("enough");
    await expect.poll(() => capture.held).toBe(true);
    // One of them, whichever place it stands in, once the picture has shrunk.
    await expect.poll(() => button("Start over").elements().length).toBe(1);
    expect(button("Start over").element().parentElement).toBe(
      button("Keep scanning").element().parentElement,
    );

    // Gone meanwhile: what the page was last told is no longer in view.
    capture.show();
    await button("Start over").click();
    await expect.poll(() => capture.held).toBe(false);
    // The thing the picture was held over may be gone: nothing of it is read again unless the camera says it.
    await expect.poll(ticked).toEqual([]);
    expect(button("Start over").query()).toBeNull();
    capture.show(NUMBER_ONLY);
    await expect.poll(() => ticked().length).toBe(1);
  });

  // The band stands in the camera's picture: a cue that made it taller or shorter would jump under the eye.
  test("keeps the band's height on a narrow phone, in Spanish too", async () => {
    await page.viewport(360, 740);
    await applyLanguage("es");
    onTestFinished(async () => {
      await applyLanguage("en");
    });
    await open("ios", NEEDS);
    await expect.poll(() => capture.running).toBe(true);
    const tall = () => document.querySelector("[data-scan-band]")?.getBoundingClientRect().height;
    capture.show(NUMBER_ONLY);
    await expect.poll(() => ticked().length).toBe(1);
    const before = tall();
    await expect.poll(later).toBe("missing");
    expect(tall()).toBe(before);
    capture.show(LABEL);
    await expect.poll(later).toBe("enough");
    expect(tall()).toBe(before);
  });

  test("never stops over a reading nobody sees: until it is known for a label, it reads on", async () => {
    // A label only by two of its fields; one alone says nothing of what it is.
    const shy: ScreenReader<"label" | "rows"> = {
      ...labelReader(NEEDS),
      weigh: (text) => (Object.keys(NEEDS.read(text).values).length > 1 ? 2 : 0),
    };
    await open("ios", NEEDS, [shy, rowsReader]);
    await expect.poll(() => capture.running).toBe(true);
    capture.show(NUMBER_ONLY);
    // Long past where a scan with something to show stops, and a few reads on.
    for (let read = 0; read < 4; read++) {
      ahead += 5000;
      await clock.passes(1000);
    }
    expect(capture.held).toBe(false);
    expect(ticked()).toEqual([]);
    // One field of what nothing names is no label in hand: the ways in stay.
    expect(primary()).toBe("photo");
    await expect.element(button("Choose File")).toBeEnabled();
    capture.show(LABEL);
    await expect.poll(() => ticked().length).toBe(2);
    expect(primary()).toBe("done");
  });
});

describe("a photo or a PDF", () => {
  test("fills the same fields as the camera, with no cue to turn it: no turning shows a photo's other side", async () => {
    const { drafts } = await open("ios", NEEDS);
    capture.still = { ...textOf(LABEL), pages: 1, pagesRead: 1 };
    pick(photo());
    await expect.poll(() => ticked().length).toBe(2);
    expect(capture.read).toEqual(["picture"]);
    // The camera rests meanwhile.
    expect(capture.running).toBe(false);
    expect(cue()).toBeUndefined();
    await button("Done").click();
    await expect.poll(drafts).toEqual([[{ rx: "6104427", count: "30" }]]);
  });

  // No camera is reading on: what a photo's reading doubts is asked about at once (part 41).
  test("asks at once about a value its reading doubts", async () => {
    await open("ios", {
      ...TARGET,
      read: (text) => ({ ...TARGET.read(text), doubt: TARGET.read(text).values.rx ? ["rx"] : [] }),
    });
    capture.still = { ...textOf(LABEL), pages: 1, pagesRead: 1 };
    pick(photo());
    await expect
      .poll(() =>
        [...document.querySelectorAll("[data-scan-field]")].map((row) => row.getAttribute("data-scan-field")),
      )
      .toEqual(["doubt", "read"]);
  });

  test("a file of a whole page is handed over as rows at once, its other readings with it", async () => {
    const { onDone, drafts } = await open("ios", TARGET, [labelReader(), rowsReader]);
    capture.still = { ...textOf(PAGE), pages: 6, pagesRead: 5 };
    pick(pdf());
    await expect.poll(drafts).toEqual([[2, { rx: "6104427" }]]);
    // The whole hand-over, so a field too many shows: the words, each reading, the page as read and the PDF.
    expect(onDone.mock.calls[0]?.[0]).toEqual({
      text: "Row one\nRow two\nRx# 6104427",
      pages: { read: 5, pages: 6 },
      readings: expect.any(Array) as unknown,
      still: { photo: false, text: expect.objectContaining({ pages: 6, pagesRead: 5 }) as unknown },
      file: expect.any(File) as unknown,
    });
  });

  test("a file nothing here reads says so", async () => {
    const { onDone } = await open("ios", TARGET, [labelReader(), rowsReader]);
    capture.still = { ...textOf({ lines: [{ text: "Just some words" }] }), pages: 1, pagesRead: 1 };
    pick(photo());
    await expect.poll(alert).toContain("Nothing to read here.");
    // A photo may be read better sharper; a file with words of its own is never told so.
    expect(alert()).toContain(scanText.text.photoHint);
    pick(pdf());
    await expect.poll(alert).not.toContain(scanText.text.photoHint);
    expect(alert()).toContain("Nothing to read here.");
    expect(onDone).not.toHaveBeenCalled();
  });

  test("where words are wanted, a photo of a barcode nothing here knows says it has none, and a file nothing here reads is handed over as words", async () => {
    const { onDone } = await open("ios", TARGET, [labelReader(), rowsReader], true);
    capture.still = {
      ...textOf(undefined, { value: "555000142", kind: "code128" }),
      pages: 1,
      pagesRead: 1,
    };
    pick(photo());
    await expect.poll(alert).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();

    capture.still = { ...textOf({ lines: [{ text: "Just some words" }] }), pages: 1, pagesRead: 1 };
    pick(photo());
    await expect.poll(() => onDone.mock.calls).toMatchObject([[{ text: "Just some words", readings: [] }]]);
  });

  // A fault in a reader's rules is no reason to leave the screen at "reading" for good.
  test("a file whose reading fails says so, and hands nothing over", async () => {
    const failing: ScreenReader<"label" | "rows"> = {
      kind: "rows",
      target: {
        ...ROWS,
        readRows: () => {
          throw new Error("a made-up fault in the rules");
        },
      },
      weigh: () => 10,
    };
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    onTestFinished(() => warned.mockRestore());
    const { onDone } = await open("ios", TARGET, [failing]);
    capture.still = { ...textOf(PAGE), pages: 1, pagesRead: 1 };
    pick(photo());
    // Something is said, whatever its words: without it the screen would stay at "reading".
    await expect.poll(alert).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();
    expect(warned.mock.calls.flat().join(" ")).toContain("a made-up fault in the rules");
  });
  test("Done on a file's record says so when another reading of it fails, and hands nothing over", async () => {
    const failing: ScreenReader<"label" | "rows"> = {
      kind: "rows",
      target: {
        ...ROWS,
        readRows: () => {
          throw new Error("a made-up fault in the rules");
        },
      },
      // Weighed under the label, so the label's record shows first and Done reads every match.
      weigh: () => 1,
    };
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    onTestFinished(() => warned.mockRestore());
    const { onDone } = await open("ios", TARGET, [labelReader(), failing]);
    capture.still = { ...textOf(LABEL), pages: 1, pagesRead: 1 };
    pick(photo());
    await expect.poll(() => ticked().length).toBe(2);
    await button("Done").click();
    await expect.poll(alert).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();
    // The screen says the same of a bad file: the log has the fault.
    expect(warned.mock.calls.flat().join(" ")).toContain("a made-up fault in the rules");
  });
});

describe("a whole page", () => {
  const outline = () => document.querySelector("[data-scan-outline]")?.getAttribute("data-scan-outline");
  const named = () => document.querySelector("[data-scan-kind]")?.getAttribute("data-scan-kind") ?? undefined;
  const band = () => document.querySelector("[data-scan-band] p:not(.invisible)")?.textContent;

  test("a scan that sorts opens on the small outline and one line, with no kind asked", async () => {
    await open("ios", TARGET, [labelReader(), rowsReader]);
    await expect.poll(() => capture.running).toBe(true);
    await expect.poll(outline).toBe("small");
    expect(band()).toBeTruthy();
    expect(document.querySelector("[data-scan-for]")).not.toBeNull();
    expect(named()).toBeUndefined();
    expect(document.querySelector("[data-scan-kinds]")).toBeNull();
    // Until a label is in hand a photo is the way on: the one primary.
    expect(primary()).toBe("photo");

    // A label's words turn the lower half into the label scan's; the outline does not move.
    capture.show(LABEL);
    await expect.poll(named).toBe("label");
    await expect.poll(() => ticked().length).toBe(2);
    expect(outline()).toBe("small");
    expect(primary()).toBe("done");
  });

  test("seen by the camera makes the outline glide out and asks for a photo, and hands over nothing", async () => {
    const { onDone } = await open("ios", TARGET, [labelReader(), rowsReader]);
    await expect.poll(() => capture.running).toBe(true);
    capture.show(PAGE);
    await expect.poll(outline).toBe("page");
    // One thing changes what to do: the line in the picture. Its name is said, and nothing covers the camera.
    expect(named()).toBe("page");
    expect(document.querySelector("[data-scan-kind-said]")?.textContent).toBeTruthy();
    expect(document.querySelector("[data-scan-line]")).toBeNull();
    expect(primary()).toBe("photo");
    // Nothing is in hand, so there is no Done to tap.
    expect(button("Done").query()).toBeNull();
    expect(onDone).not.toHaveBeenCalled();
  });

  const inFoot = (name: string) =>
    page
      .elementLocator(document.querySelector<HTMLElement>("[data-scan-ways]")!)
      .getByRole("button", { name, exact: true });

  /** The stand-in camera's still, as the phone hands it over. */
  const still = async () => {
    const bytes = new Uint8Array(await photo().arrayBuffer());
    return btoa(String.fromCharCode(...bytes));
  };
  /** Whether the phone's own camera was opened: the hidden input's click, which a test never follows. */
  const ownCamera = () => {
    const opened = vi.fn();
    document.querySelector<HTMLInputElement>("[data-scan-photo]")!.click = opened;
    return opened;
  };

  /** A page seen by a running camera that can give a whole photo; the foot's Take Photo. */
  const ready = async () => {
    const opened = await open("ios", TARGET, [labelReader(), rowsReader]);
    await expect.poll(() => capture.running).toBe(true);
    capture.show(PAGE);
    await expect.poll(outline).toBe("page");
    capture.photo = await still();
    capture.still = { ...textOf(PAGE), pages: 1, pagesRead: 1 };
    const take = () =>
      page
        .elementLocator(document.querySelector("[data-scan-ways]")!)
        .getByRole("button", { name: "Take Photo" });
    return { ...opened, take };
  };

  test("while the still is on its way Take Photo waits: a second tap takes no second one", async () => {
    let come = () => {};
    const { drafts, take } = await ready();
    capture.photoWait = new Promise((done) => (come = done));
    const opened = ownCamera();
    await take().click();
    // The row stands still, its primary at work.
    const lead = document.querySelector<HTMLButtonElement>("[data-scan-primary]")!;
    await expect.poll(() => lead.disabled).toBe(true);
    expect(primary()).toBe("photo");
    expect(capture.photos).toBe(1);
    come();
    await expect.poll(drafts).toEqual([[2, { rx: "6104427" }]]);
    expect(capture.photos).toBe(1);
    expect(opened).not.toHaveBeenCalled();
  });

  test("a still that fails: the live view stays and says to try again, nothing opens by itself, and the next tap is a photo (B-4037)", async () => {
    const { drafts, take } = await ready();
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    onTestFinished(() => warned.mockRestore());
    const opened = ownCamera();
    const band = () => document.querySelector("[data-scan-band]")?.textContent ?? "";
    // From the tap, the band says a photo is on its way.
    let come: () => void = () => undefined;
    capture.photoWait = new Promise((resolve) => (come = resolve));
    capture.photoFails = true;
    await take().click();
    await expect.poll(band).toContain(scanText.text.still.hold);
    come();
    await expect.poll(band).toContain(scanText.text.display.noPhoto);
    expect(opened).not.toHaveBeenCalled();
    expect(capture.running).toBe(true);
    // The next tap asks the camera again, and its photo is read.
    capture.photoWait = null;
    capture.photoFails = false;
    await take().click();
    await expect.poll(drafts).toEqual([[2, { rx: "6104427" }]]);
    expect(capture.photos).toBe(2);
    expect(opened).not.toHaveBeenCalled();
  });

  test("a photo that fails and leaves no camera: the screen says the camera stopped, and Start over brings it back", async () => {
    const { take } = await ready();
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    onTestFinished(() => warned.mockRestore());
    capture.photoFails = true;
    await take().click();
    await expect
      .poll(() => document.querySelector("[data-scan-band]")?.textContent)
      .toContain(scanText.text.display.noPhoto);
    capture.end("failed");
    await expect.poll(alert).toContain("The camera stopped.");
    await button("Start over").click();
    await expect.poll(() => capture.running).toBe(true);
    await expect.poll(alert).toBeUndefined();
  });

  test("Take Photo is one tap: the running camera's own still, 10 megapixels on a phone, is read at once", async () => {
    const { drafts, take } = await ready();
    capture.photoSize = { width: 3648, height: 2736 };
    const opened = ownCamera();
    await take().click();
    // Handed over as a photo from the phone's camera is: the page's rows, with what the camera had read.
    await expect.poll(drafts).toEqual([[2, { rx: "6104427" }]]);
    expect(capture.photos).toBe(1);
    expect(opened).not.toHaveBeenCalled();
  });

  test("a small still is read at once too where it is all the camera has: the phone's own would give no more", async () => {
    const { drafts, take } = await ready();
    capture.photoSize = { width: 1920, height: 1440, most: true };
    const opened = ownCamera();
    await take().click();
    await expect.poll(drafts).toEqual([[2, { rx: "6104427" }]]);
    expect(opened).not.toHaveBeenCalled();
  });

  test("a still smaller than a photo, or none, opens the phone's camera, then and after", async () => {
    await open("ios", TARGET, [labelReader(), rowsReader]);
    await expect.poll(() => capture.running).toBe(true);
    capture.show(PAGE);
    await expect.poll(outline).toBe("page");
    capture.photo = await still();
    capture.photoSize = { width: 1920, height: 1440 };
    const opened = ownCamera();
    await inFoot("Take Photo").click();
    await expect.poll(() => opened.mock.calls.length).toBe(1);
    expect(capture.photos).toBe(1);
    // Asked once: the next tap goes straight to the phone's camera.
    await inFoot("Take Photo").click();
    await expect.poll(() => opened.mock.calls.length).toBe(2);
    expect(capture.photos).toBe(1);
  });

  test("Change, then Label, goes on with what came into view meanwhile, and the page isn't seen again", async () => {
    let reads = 0;
    const target = {
      ...TARGET,
      read: (text: Parameters<typeof TARGET.read>[0]) => (reads++, TARGET.read(text)),
    };
    const { drafts } = await open("ios", target, [labelReader(target), rowsReader]);
    await expect.poll(() => capture.running).toBe(true);
    capture.show(PAGE);
    await expect.poll(named).toBe("page");
    // The camera says only what changed: once, while a page is what it shows, and never again.
    capture.show({ lines: [...PAGE.lines, { text: "QTY: 30" }] });
    await button("Change").click();
    // The kinds stand where the name was, the one shown ticked and in the focus.
    const kind = (is: string) =>
      document.querySelector<HTMLInputElement>(`input[name="scan-kind"][value="${is}"]`)!;
    await expect.poll(() => kind("page")?.checked).toBe(true);
    expect(document.activeElement).toBe(kind("page"));
    // The one shown, tapped: the row closes on it, and the scan no longer names it anything else.
    kind("page").click();
    await expect.poll(() => document.querySelector("[data-scan-kinds]")).toBeNull();
    expect(named()).toBe("page");
    await button("Change").click();
    await expect.poll(() => kind("page")?.checked).toBe(true);
    kind("label").click();
    // A tap wins and stays: the name is back, the way to change it again in the focus.
    await expect.poll(named).toBe("label");
    await expect.element(button("Change")).toHaveFocus();
    await expect.poll(ticked).toContain("Count: read30");
    expect(outline()).toBe("small");
    // It still looks like a page, and is read often enough to be weighed again.
    const before = reads;
    await expect.poll(() => reads).toBeGreaterThan(before + 4);
    expect(named()).toBe("label");
    await button("Done").click();
    await expect.poll(drafts).toEqual([[{ rx: "6104427", count: "30" }]]);
  });

  test("a bottle taken for a page part-way goes on by one tap, with what was read and what came since (B-4486)", async () => {
    let weighed = 0;
    const label = labelReader({ ...TARGET, read: (text) => (weighed++, TARGET.read(text)) });
    const { drafts } = await open("ios", TARGET, [label, rowsReader]);
    await expect.poll(() => capture.running).toBe(true);
    capture.show({ lines: [{ text: "Rx# 6104427" }] });
    await expect.poll(named).toBe("label");
    expect(button("It's a label").query()).toBeNull();
    // Its number has turned out of view by the time it looks like a page.
    capture.show({ lines: PAGE.lines.slice(0, 2) });
    await expect.poll(named).toBe("page");
    capture.show({ lines: [...PAGE.lines.slice(0, 2), { text: "QTY: 30" }] });
    await button("It's a label").click();
    await expect.poll(named).toBe("label");
    await expect.element(button("Change")).toHaveFocus();
    expect(button("It's a label").query()).toBeNull();
    await expect.poll(() => ticked().length).toBe(2);
    // It still looks like a page, read after read: the person's own say holds.
    for (const row of ["Row three", "Row four"]) {
      const before = weighed;
      capture.show({ lines: [...PAGE.lines.slice(0, 2), { text: row }, { text: "QTY: 30" }] });
      await expect.poll(() => weighed).toBeGreaterThan(before + 4);
      expect(named()).toBe("label");
    }
    await button("Done").click();
    await expect.poll(drafts).toEqual([[{ rx: "6104427", count: "30" }]]);
  });

  test("a page with nothing of a label read from it offers no way back to one", async () => {
    await open("ios", TARGET, [labelReader(), rowsReader]);
    await expect.poll(() => capture.running).toBe(true);
    capture.show({ lines: PAGE.lines.slice(0, 2) });
    await expect.poll(named).toBe("page");
    expect(button("It's a label").query()).toBeNull();
  });

  test("with nothing else to read starts no camera, and takes a photo or a file", async () => {
    const { drafts } = await open("ios", TARGET, [rowsReader]);
    // The line is the one for a photo: how to hold a thing to the camera would name an outline that isn't there.
    await expect.element(page.getByText("Take a photo of it.")).toBeVisible();
    expect(page.getByText("Hold it still.").query()).toBeNull();
    expect(capture.starts).toBe(0);
    expect(button("Done").query()).toBeNull();
    expect(button("Use the camera").query()).toBeNull();
    expect(document.querySelector("[data-scan-photo]")?.getAttribute("capture")).toBe("environment");
    capture.still = { ...textOf(PAGE), pages: 1, pagesRead: 1 };
    pick(photo());
    await expect.poll(drafts).toEqual([[2]]);
  });

  test("is forgotten when the app is left while a file's record shows", async () => {
    await open("ios", TARGET, [labelReader(), rowsReader]);
    capture.still = { ...textOf(LABEL), pages: 1, pagesRead: 1 };
    pick(photo());
    await expect.poll(() => ticked().length).toBe(2);
    hide();
    capture.leave();
    await expect.poll(ticked).toEqual([]);
    show();
    capture.back();
    await expect.poll(() => capture.running).toBe(true);
    expect(page.getByText(/^The scan stopped/).query()).toBeNull();
  });

  test("is forgotten when the app is left while its text waits for what the readers read with", async () => {
    const { onDone, loaded } = await open("ios", TARGET, [labelReader(), rowsReader], false, true);
    capture.still = { ...textOf(PAGE), pages: 1, pagesRead: 1 };
    pick(pdf());
    await expect.element(page.getByText("Getting ready.")).toBeVisible();
    hide();
    capture.leave();
    show();
    capture.back();
    await expect.poll(() => capture.running).toBe(true);
    await loaded();
    // The rows would be handed over a moment after: the camera reading on is past that.
    capture.show(LABEL);
    await expect.poll(() => ticked().length).toBe(2);
    expect(onDone).not.toHaveBeenCalled();
  });

  test.each([
    { how: "from too close", near: true, says: "Hold the phone a little farther away" },
    { how: "otherwise", near: false, says: "Try again closer" },
  ])(
    "a photo of the running camera with no words, taken $how: the camera stays on, the note says what to do, and it reads on",
    async ({ near, says }) => {
      const { drafts } = await open();
      await expect.poll(() => capture.running).toBe(true);
      // A still with no words in it.
      capture.photo = btoa(String.fromCharCode(...new Uint8Array(await photo().arrayBuffer())));
      capture.photoSize = { width: 4032, height: 3024, near };
      capture.still = { ...textOf(), pages: 1, pagesRead: 1 };
      const starts = capture.starts;
      await button("Take Photo").click();
      await expect.poll(alert).toContain(says);
      expect(primary()).toBe("photo");
      expect([capture.running, capture.starts]).toEqual([true, starts]);
      expect(document.querySelector("[data-scan-size]")?.getAttribute("data-scan-size")).toBe("big");
      expect(button("Use the camera").query()).toBeNull();
      // The same camera goes on reading, with no tap.
      capture.show(LABEL);
      await expect.poll(() => ticked().length).toBe(2);
      await button("Done").click();
      await expect.poll(drafts).toEqual([[{ rx: "6104427", count: "30" }]]);
    },
  );

  test("a photo of the running camera whose words are nothing it reads says so, the camera on", async () => {
    await open();
    await expect.poll(() => capture.running).toBe(true);
    capture.photo = btoa(String.fromCharCode(...new Uint8Array(await photo().arrayBuffer())));
    capture.still = { ...textOf({ lines: [{ text: "MADE UP POSTER" }] }), pages: 1, pagesRead: 1 };
    await button("Take Photo").click();
    await expect.poll(alert).toBeTruthy();
    expect(button("Use the camera").query()).toBeNull();
    capture.show(LABEL);
    await expect.poll(() => ticked().length).toBe(2);
  });

  test("after a photo with no words, Take Photo is the one way on, and the note says how; the camera's own button is back once something is read", async () => {
    await open();
    // A photo chosen, then one just taken.
    for (const way of ["[data-scan-file]", "[data-scan-photo]"]) {
      capture.still = { ...textOf(), pages: 1, pagesRead: 1 };
      pick(photo(), way);
      await expect.poll(alert).toContain("No words found in that photo. Try again closer");
      expect(primary()).toBe("photo");
      expect(button("Use the camera").query()).toBeNull();

      capture.still = { ...textOf(LABEL), pages: 1, pagesRead: 1 };
      pick(photo(), way);
      await expect.poll(() => ticked().length).toBe(2);
      await expect.element(button("Use the camera")).toBeVisible();
    }
  });

  test("says how much of a long PDF it read, and what it couldn't", async () => {
    await open();
    capture.still = { ...textOf(LABEL), pages: 6, pagesRead: 5 };
    pick(pdf());
    await expect.element(page.getByRole("status")).toHaveTextContent("Read the first 5 of 6 pages.");
    expect(ticked().length).toBe(2);

    capture.still = { ...textOf(), pages: 1, pagesRead: 1 };
    pick(pdf());
    await expect.poll(alert).toContain("No words found in that file.");
    expect(ticked()).toEqual([]);
    // Its note names no better photo, so the camera is still offered.
    await expect.element(button("Use the camera")).toBeVisible();

    pick(new File(["hello"], "notes.txt", { type: "text/plain" }));
    await expect.poll(alert).toContain("Only photos");
    await button("Use the camera").click();
    await expect.poll(() => capture.running).toBe(true);
  });
});

// The seam to the reader of devices' screens (prd-scan-displays'), which reads the picture itself.
describe("where devices are read too", () => {
  const openWith = async (
    guide?: readonly GuideKind[],
    {
      kinds = ["cuff", "scale"],
      camera = true,
      list = false,
      onPaper,
    }: { kinds?: readonly DisplayKind[]; camera?: boolean; list?: boolean; onPaper?: () => void } = {},
  ) => {
    onPhone("ios");
    capture.can = camera;
    const taken: Blob[] = [];
    const seen: (DisplayKind | null | undefined)[] = [];
    const onCheck = vi.fn();
    const onDone = vi.fn();
    const Place = () => {
      const [count, setCount] = useState(0);
      return (
        <>
          {/* The place lists its devices' photos itself: here, only how many. */}
          <p data-test-strip="">{count} taken</p>
          <ScanScreen
            readers={list ? [labelReader(), rowsReader] : [labelReader()]}
            words={{
              title: "Scan it",
              sheet: "Add it from text",
              how: "Hold it still.",
              nothing: "Nothing here.",
            }}
            device={{
              kinds,
              onPhoto: (picture, named) => {
                seen.push(named);
                taken.push(picture);
                setCount(taken.length);
              },
              count,
              onCheck,
            }}
            guide={guide}
            onPaper={onPaper}
            onDone={onDone}
            onCancel={() => {}}
          />
        </>
      );
    };
    const { unmount } = await render(<Place />);
    if (camera) await expect.poll(() => capture.running).toBe(true);
    return { taken, seen, onCheck, onDone, unmount };
  };

  test("it opens with a short row for each kind it reads and the way that reads it best; gone once something is seen (B-4045, B-4635)", async () => {
    await openWith(["label", "device", "list", "labs", "paper"]);
    const tiles = () =>
      [...document.querySelectorAll("[data-scan-guide-kind]")].map((one) =>
        one.getAttribute("data-scan-guide-kind"),
      );
    await expect.poll(tiles).toEqual(["label", "device", "list", "labs", "paper"]);
    const guide = document.querySelector<HTMLElement>("[data-scan-guide]")!;
    const { ways } = scanText.text.kind.guide;
    const rows = [...guide.querySelectorAll("[data-scan-guide-kind]")];
    expect(rows.map((row) => Object.values(ways).find((way) => row.textContent.endsWith(way)))).toEqual([
      ways.turn,
      ways.photo,
      ways.photo,
      ways.pdf,
      ways.pdf,
    ]);
    // Short: how to scan each waits behind them.
    expect(document.querySelector("[data-scan-how-to-kind]")).toBeNull();
    // The band speaks of them; the quiet line they replace is not there too.
    await expect
      .poll(() => document.querySelector("[data-scan-band] p:not(.invisible)")?.textContent)
      .toBe(scanText.text.kind.point);
    expect(document.querySelector("[data-scan-for]")).toBeNull();
    capture.show({ lines: [{ text: "SYS mmHg" }, { text: "DIA mmHg" }, { text: "PULSE" }] });
    await expect.poll(() => document.querySelector("[data-scan-guide]")).toBeNull();
  });

  const howTo = () => document.querySelector<HTMLDialogElement>("dialog[data-scan-how-to][open]");
  const howToOf = (kind: string) => howTo()?.querySelector<HTMLElement>(`[data-scan-how-to-kind="${kind}"]`);

  test("a row opens the how-to at its own kind, the medicines apart; Done goes back to it, and nothing is read behind it till then (B-4635)", async () => {
    await page.viewport(375, 667);
    await openWith(["label", "device", "list", "labs", "paper"]);
    const row = page.elementLocator(
      await found(() => document.querySelector<HTMLElement>('[data-scan-guide-kind="device"]')),
    );
    await userEvent.click(row);
    const shown = await found(howTo);
    expect(
      [...shown.querySelectorAll("[data-scan-how-to-kind]")].map((one) =>
        one.getAttribute("data-scan-how-to-kind"),
      ),
    ).toEqual(["bottle", "box", "jar", "device", "list", "labs", "paper"]);
    const device = await found(() => howToOf("device"));
    // Only the devices this phone reads are named.
    const { cuff, scale, oximeter } = scanText.text.kind.guide.devices;
    expect(device.textContent.toLowerCase()).toContain(`${cuff} or ${scale}.`);
    expect(device.textContent.toLowerCase()).not.toContain(oximeter);
    // Done is in view, however long the words.
    const done = page.elementLocator(shown).getByRole("button", { name: "Done" });
    expect(done.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(667);
    await userEvent.click(done);
    await expect.poll(howTo).toBeNull();
    expect(document.activeElement).toBe(row.element());

    await userEvent.click(page.getByRole("button", { name: scanText.text.kind.guide.open }));
    const again = await found(howTo);
    capture.show({ lines: [{ text: "SYS mmHg" }, { text: "DIA mmHg" }, { text: "PULSE" }] });
    // Longer than the scan takes to say a device is one.
    await clock.passes(NOTHING_MS);
    expect(document.querySelector("[data-scan-guide]")).not.toBeNull();
    expect(howTo()).toBe(again);
    expect(capture.running).toBe(true);
    // What is in view is read once it closes.
    await userEvent.click(page.elementLocator(again).getByRole("button", { name: "Done" }));
    await expect.poll(() => document.querySelector("[data-scan-guide]")).toBeNull();
  });

  // Every part where the words are longest and the room least; at the other size the first, a middle one and the last.
  test.each([
    ["en", 375, 667, ["label", "device", "paper"]],
    ["es", 320, 568, ["label", "device", "list", "labs", "paper"]],
  ] as const)(
    "the part a row was tapped for is marked, alone, its name in view and focused (%s, %i px; B-4635)",
    async (language, width, height, tapped) => {
      await page.viewport(width, height);
      await applyLanguage(language);
      try {
        await openWith(["label", "device", "list", "labs", "paper"]);
        const marked = () => [
          ...document.querySelectorAll<HTMLElement>('[data-scan-how-to] [aria-current="true"]'),
        ];
        const close = async () => {
          await userEvent.keyboard("{Escape}");
          await expect.poll(howTo).toBeNull();
        };
        for (const kind of tapped) {
          const row = await found(() =>
            document.querySelector<HTMLElement>(`[data-scan-guide-kind="${kind}"]`),
          );
          await userEvent.click(page.elementLocator(row));
          await expect.poll(() => document.activeElement?.tagName).toBe("H3");
          const [part, ...others] = marked();
          expect(others).toEqual([]);
          const parts = [...(part?.querySelectorAll("[data-scan-how-to-kind]") ?? [])];
          expect(parts.map((one) => one.getAttribute("data-scan-how-to-kind"))).toEqual(
            kind === "label" ? ["bottle", "box", "jar"] : [kind],
          );
          expect(parts[0]?.contains(document.activeElement)).toBe(true);
          // Clear of the fades over and under what scrolls.
          const words = (
            await found(() => part?.closest("ul")?.parentElement ?? null)
          ).getBoundingClientRect();
          const name = (await found(() => document.activeElement)).getBoundingClientRect();
          expect(name.top).toBeGreaterThanOrEqual(words.top + (kind === "label" ? 0 : 24));
          expect(name.bottom).toBeLessThanOrEqual(words.bottom - 24);
          await close();
        }
        await userEvent.click(
          page.elementLocator(await found(() => document.querySelector<HTMLElement>("[data-scan-how-open]"))),
        );
        await found(howTo);
        expect(marked()).toEqual([]);
      } finally {
        await applyLanguage("en");
      }
    },
  );

  test("a medicine's picture opens large and closes back to the how-to as it was, the scan still waiting (B-4661)", async () => {
    await page.viewport(320, 568);
    await openWith(["label", "device"]);
    await userEvent.click(page.getByRole("button", { name: scanText.text.kind.guide.open }));
    const shown = await found(howTo);
    const jar = await found(() => shown.querySelector<HTMLElement>('[data-scan-how-to-enlarge="jar"]'));
    // What shows nothing more when large is no button.
    expect(shown.querySelectorAll("[data-scan-how-to-enlarge]")).toHaveLength(3);
    const large = () => document.querySelector<HTMLElement>("[data-scan-how-to-large]");
    const words = await found(() => howToOf("jar")?.closest("ul")?.parentElement ?? null);
    jar.scrollIntoView({ block: "center" });
    const at = words.scrollTop;
    expect(at).toBeGreaterThan(0);
    for (const close of ["tap", "Escape", "X"] as const) {
      await userEvent.click(page.elementLocator(jar));
      const own = await found(large);
      expect(own.dataset.scanHowToLarge).toBe("jar");
      if (close === "tap") await userEvent.click(page.elementLocator(own).getByRole("heading"));
      else if (close === "Escape") await userEvent.keyboard("{Escape}");
      else await userEvent.click(page.elementLocator(own).getByRole("button"));
      await expect.poll(large).toBeNull();
      expect(howTo()).toBe(shown);
      expect(document.activeElement).toBe(jar);
      expect(words.scrollTop).toBe(at);
    }
    expect(capture.running).toBe(true);
  });

  test("Paperwork's part of the how-to goes on to choosing its files, where they can be kept (B-4638)", async () => {
    const onPaper = vi.fn();
    const chooser = () => howToOf("paper")?.querySelector<HTMLElement>("button") ?? null;
    const open = async () => {
      await userEvent.click(page.getByRole("button", { name: scanText.text.kind.guide.open }));
      await found(() => howToOf("paper"));
    };
    const { unmount } = await openWith(["label", "paper"], { onPaper });
    await open();
    await userEvent.click(page.elementLocator(await found(chooser)));
    expect(onPaper).toHaveBeenCalledOnce();
    await unmount();
    await openWith(["label", "paper"]);
    await open();
    expect(chooser()).toBeNull();
  });

  const strip = () => document.querySelector("[data-test-strip]")?.textContent;

  test("the band's line is the screen's most noticeable words: 18 px, with room for two lines before a second comes (B-4044)", async () => {
    await openWith();
    await expect.poll(() => document.querySelector("[data-scan-band] p:not(.invisible)")).not.toBeNull();
    const band = document.querySelector<HTMLElement>("[data-scan-band]")!;
    const shown = band.querySelector<HTMLElement>("p:not(.invisible)")!;
    const look = getComputedStyle(shown);
    expect(look.fontSize).toBe("18px");
    expect(Number(look.fontWeight)).toBeGreaterThanOrEqual(600);
    // Two lines' room from the start: nothing under the band moves when a longer line comes.
    const lines = 2 * parseFloat(look.lineHeight);
    expect(band.getBoundingClientRect().height).toBeGreaterThanOrEqual(lines);
    const before = band.getBoundingClientRect().height;
    capture.show({ lines: [{ text: "SYS mmHg" }, { text: "DIA mmHg" }, { text: "PULSE" }] });
    await expect.poll(() => band.querySelector("p:not(.invisible)")?.textContent).toContain("device");
    expect(band.getBoundingClientRect().height).toBe(before);
  });

  test("what the place holds is a list of rows: a row's tap opens its check, its x removes it, and Undo stands in a removed one's place", async () => {
    onPhone("ios");
    const opened = vi.fn();
    const Place = () => {
      const [gone, setGone] = useState(false);
      return (
        <ScanScreen
          readers={[labelReader()]}
          words={{
            title: "Scan it",
            sheet: "Add it from text",
            how: "Hold it still.",
            nothing: "Nothing here.",
          }}
          device={{ kinds: ["cuff"], onPhoto: () => {}, count: 1, onCheck: () => {} }}
          another={{
            kept: [
              {
                id: "device-1",
                icon: <span data-test-lead="" />,
                name: "Blood pressure",
                under: "121/79",
                says: "Kept.",
                onOpen: () => void opened("device"),
                remove: { label: "Remove Blood pressure", onPress: () => {} },
              },
              {
                id: 2,
                icon: <span data-test-lead="" />,
                name: "A made-up list",
                under: "3 medications",
                says: "Kept.",
                doubt: true,
                onOpen: () => void opened("list"),
                remove: { label: "Remove A made-up list", onPress: () => setGone(true) },
                ...(gone && { gone: { said: "A made-up list removed", onUndo: () => setGone(false) } }),
              },
            ],
            onDone: () => {},
            onAll: () => {},
          }}
          onDone={() => {}}
          onCancel={() => {}}
        />
      );
    };
    await render(<Place />);
    const rows = () => document.querySelectorAll("[data-scan-kept]").length;
    await expect.poll(rows).toBe(2);
    // One "?" on the row whose check has a doubt, none on the other.
    expect(document.querySelectorAll("[data-scan-item-doubt]")).toHaveLength(1);
    await page.getByRole("button", { name: /^A made-up list/ }).click();
    expect(opened).toHaveBeenLastCalledWith("list");
    await page.getByRole("button", { name: /^Blood pressure/ }).click();
    expect(opened).toHaveBeenLastCalledWith("device");
    await button("Remove A made-up list").click();
    await expect.poll(rows).toBe(1);
    await expect.element(page.getByText("A made-up list removed")).toBeVisible();
    await button("Undo").click();
    await expect.poll(rows).toBe(2);
  });

  test("a photo with no words goes to the devices' reader, the camera runs on, and Done opens their check", async () => {
    const { taken, onCheck, onDone } = await openWith();
    // A label's camera alone sorts too once devices are read: no field shows before something says what it is.
    expect(document.querySelector("[data-scan-for]")?.textContent).toContain("device");
    expect(ticked()).toEqual([]);
    capture.still = { ...textOf(), pages: 1, pagesRead: 1 };
    pick(photo());
    await expect.poll(() => taken.length).toBe(1);
    await expect.poll(strip).toBe("1 taken");
    expect(alert()).toBeUndefined();
    // The camera, which gave way to the photo, is on again by itself.
    await expect.poll(() => capture.running).toBe(true);
    // The line in the picture is the device's from then on: the next thing snapped is most likely another.
    const line = () => document.querySelector("[data-scan-band] p:not(.invisible)")?.textContent;
    await expect.poll(line).toContain("device");
    // A device's own few words place nothing either.
    capture.still = {
      ...textOf({ lines: [{ text: "SYS 128" }, { text: "DIA 82" }] }),
      pages: 1,
      pagesRead: 1,
    };
    pick(photo());
    await expect.poll(strip).toBe("2 taken");
    await button("Done").click();
    expect(onCheck).toHaveBeenCalledOnce();
    expect(onDone).not.toHaveBeenCalled();
  });

  test("a list's drawing shows the photo button pressed, each time it comes round; a real tap then takes the photo", async () => {
    // Only the starts sent here count: the drawings' own come on the clock, and one between two steps undoes a step.
    const own = (event: Event) => event.isTrusted && event.stopImmediatePropagation();
    document.addEventListener("animationstart", own, true);
    onTestFinished(() => document.removeEventListener("animationstart", own, true));
    const { taken } = await openWith(undefined, { list: true });
    const starts = (kind: string) =>
      document
        .querySelector(`[data-scan-example=${kind}]`)!
        .dispatchEvent(new AnimationEvent("animationstart", { bubbles: true }));
    const tap = () => document.querySelector("[data-photo-tap]");
    await expect.poll(() => document.querySelector("[data-scan-example=list]")).not.toBeNull();
    expect(tap()).toBeNull();
    starts("list");
    await expect.poll(tap).not.toBeNull();
    const first = tap()!;
    expect(first.closest("button")?.dataset.scanWay).toBe("photo");
    expect(document.querySelector("[data-scan-ahead] [data-photo-caught]")).not.toBeNull();
    // Nothing for a drawing that wants no photo.
    starts("jar");
    await expect.poll(tap).toBeNull();
    starts("list");
    await expect.poll(tap).not.toBeNull();
    expect(tap()).not.toBe(first);
    // The press only shows: a person's own tap, meanwhile, takes the running camera's photo, with nothing picked.
    const still = photo();
    capture.photo = btoa(String.fromCharCode(...new Uint8Array(await still.arrayBuffer())));
    capture.still = { ...textOf(), pages: 1, pagesRead: 1 };
    await button("Take Photo").click();
    await expect.poll(() => taken.length).toBe(1);
    expect(capture.photos).toBe(1);
    expect(tap()).toBeNull();
  });

  test("example drawings turn in the outline as it opens: what this phone scans, gone once words are in view", async () => {
    await openWith();
    const drawn = () =>
      [...document.querySelectorAll("[data-scan-outline] [data-scan-example]")].map((one) =>
        one.getAttribute("data-scan-example"),
      );
    // The three medicines, then one device of the two this phone reads: this place reads no list.
    await expect.poll(drawn).toEqual(["bottle", "box", "jar", "cuff"]);
    // The medicines turn, the device stands still.
    const turns = (kind: string) =>
      [...document.querySelectorAll(`[data-scan-example=${kind}] svg`)].some(
        (layer) => layer.getAnimations().length > 0,
      );
    expect(["bottle", "box", "jar", "cuff"].map(turns)).toEqual([true, true, true, false]);
    // The band names the one showing. Told again at each look: the bottle's own start may come in between.
    const line = () => document.querySelector("[data-scan-band] p:not(.invisible)")?.textContent;
    const shows = (kind: string) => {
      document
        .querySelector(`[data-scan-example=${kind}]`)
        ?.dispatchEvent(new AnimationEvent("animationstart", { bubbles: true }));
      return line();
    };
    await expect.poll(() => shows("box")).toContain("Drug Facts");
    await expect.poll(() => shows("jar")).toContain("Supplement Facts");
    capture.show({ lines: [{ text: "SOMETHING" }] });
    await expect.poll(drawn).toEqual([]);
    // Gone for the sitting: an empty picture again brings none back.
    capture.show({ lines: [] });
    await expect.poll(() => document.querySelector("[data-scan-line]")).toBeNull();
    expect(drawn()).toEqual([]);
  });

  test("a device's photo after the camera took something for a label: the label is let go, and Done opens the check", async () => {
    const { taken, onCheck, onDone } = await openWith();
    capture.show(LABEL);
    await expect
      .poll(() => document.querySelector("[data-scan-kind]")?.getAttribute("data-scan-kind"))
      .toBe("label");
    capture.still = { ...textOf(), pages: 1, pagesRead: 1 };
    pick(photo());
    await expect.poll(() => taken.length).toBe(1);
    await expect.poll(() => document.querySelector("[data-scan-kind]")).toBeNull();
    await expect.poll(strip).toBe("1 taken");
    await button("Done").click();
    expect(onCheck).toHaveBeenCalledOnce();
    expect(onDone).not.toHaveBeenCalled();
  });

  test("Label by hand, then a device's photo: its strip shows and Done opens the check, no empty label (B-3927)", async () => {
    const { taken, onCheck, onDone } = await openWith();
    capture.show(LABEL);
    await expect
      .poll(() => document.querySelector("[data-scan-kind]")?.getAttribute("data-scan-kind"))
      .toBe("label");
    // The kind already shown, tapped: the person's own say, which a device's photo does not take back.
    await button("Change").click();
    document.querySelector<HTMLInputElement>('input[name="scan-kind"][value="label"]')!.click();
    await expect.poll(() => document.querySelector('input[name="scan-kind"]')).toBeNull();
    capture.still = { ...textOf(), pages: 1, pagesRead: 1 };
    pick(photo());
    await expect.poll(() => taken.length).toBe(1);
    await expect.poll(strip).toBe("1 taken");
    await button("Done").click();
    expect(onCheck).toHaveBeenCalledOnce();
    expect(onDone).not.toHaveBeenCalled();
  });

  test("a label's photo is still the label's; Device by hand hands every photo over unread", async () => {
    const { taken } = await openWith();
    capture.still = { ...textOf(LABEL), pages: 1, pagesRead: 1 };
    pick(photo());
    await expect.poll(() => ticked().length).toBe(2);
    expect(taken.length).toBe(0);
    await button("Use the camera").click();
    await expect.poll(() => capture.running).toBe(true);
    capture.show(LABEL);
    await expect
      .poll(() => document.querySelector("[data-scan-kind]")?.getAttribute("data-scan-kind"))
      .toBe("label");
    await button("Change").click();
    document.querySelector<HTMLInputElement>('input[name="scan-kind"][value="device"]')!.click();
    await expect
      .poll(() => document.querySelector("[data-scan-kind]")?.getAttribute("data-scan-kind"))
      .toBe("device");
    // The same label's photo, now a device's by the person's say: not read for words at all.
    pick(photo());
    await expect.poll(() => taken.length).toBe(1);
    expect(ticked()).toEqual([]);
  });

  test("a phone that reads no device draws none in the outline, still offers it, and hands a cuff's photo on by its words", async () => {
    const { taken, seen } = await openWith(undefined, { kinds: [] });
    await expect
      .poll(() =>
        [...document.querySelectorAll("[data-scan-outline] [data-scan-example]")].map((drawn) =>
          drawn.getAttribute("data-scan-example"),
        ),
      )
      .toEqual(["bottle", "box", "jar"]);
    capture.show(LABEL);
    await expect
      .poll(() => document.querySelector("[data-scan-kind]")?.getAttribute("data-scan-kind"))
      .toBe("label");
    await button("Change").click();
    await expect.poll(() => document.querySelector('input[name="scan-kind"][value="device"]')).not.toBeNull();
    const cuff = { lines: [{ text: "SYSTOLIC mmHg" }, { text: "DIASTOLIC mmHg" }, { text: "PULSE /min" }] };
    capture.still = { ...textOf(cuff), pages: 1, pagesRead: 1 };
    pick(photo());
    await expect.poll(() => taken.length).toBe(1);
    expect(seen).toEqual(["cuff"]);
  });

  test("where no camera runs, a photo of a device is added as one, unread, and Done opens its check; a PDF is still read", async () => {
    const { taken, seen, onCheck } = await openWith(undefined, { camera: false });
    const input = await found(() => document.querySelector<HTMLInputElement>("[data-scan-device-photo]"));
    const opened = vi.spyOn(input, "click").mockImplementation(() => {});
    expect(button("Done").query()).toBeNull();
    await button("Choose Device Photo").click();
    expect(opened).toHaveBeenCalledOnce();
    await page.elementLocator(input).upload(photo());
    await expect.poll(() => taken.length).toBe(1);
    expect(seen).toEqual([null]);
    expect(capture.read).toEqual([]);
    // A made-up PDF of nothing: the readers got it, and say so.
    pick(pdf());
    await expect.poll(alert).toBeTruthy();
    expect(taken).toHaveLength(1);
    await button("Done").click();
    expect(onCheck).toHaveBeenCalledOnce();
  });
});

describe("what Google's reader sends", () => {
  test("is told once on Android, before anything starts", async () => {
    await open("android");
    await expect.element(page.getByRole("heading", { name: "Your phone reads the page." })).toBeVisible();
    expect(capture.starts).toBe(0);
    await button("Start scanning").click();
    await expect.poll(() => capture.starts).toBe(1);

    await open("android");
    await expect.poll(() => capture.starts).toBe(2);
  });
});

describe("a food's package beside a medicine's reader", () => {
  const NAMES = drugNames(["Calcium", "Iron"]);
  const medicine = medicationTarget({
    matchName: (text) => matchDrug(text, NAMES),
    nearestNames: () => [],
    passes: [],
    now: () => new Date(2026, 11, 23),
    turn: { contacts: [] },
  });
  const words = { label: (key: string) => key };
  /** The medicine's reader first, as in every scanner that has both. */
  const READERS: ScreenReader<"medicine" | "food">[] = [
    {
      kind: "medicine",
      target: medicine,
      weigh: (text) => weighLabel(medicine.read(text), 0, text),
      words,
    },
    {
      kind: "food",
      target: nutritionTarget(foodNamer([{ name: "Crunch", item: "food" }])),
      weigh: weighNutrition,
      words,
    },
  ];
  type Shown = Parameters<typeof capture.show>[0];
  const rows = (lines: readonly { text: string }[]): NonNullable<Shown> => ({
    lines: lines.map(({ text }) => ({ text })),
  });
  const start = async (shown: NonNullable<Shown>, retakes?: "nutrition") => {
    onPhone("ios");
    const onDone = vi.fn<(found: ScanFound<"medicine" | "food">) => void>();
    await render(
      <ScanScreen
        readers={retakes ? READERS.slice(1) : READERS}
        retakes={retakes}
        words={{ title: "Scan it", sheet: "Text", how: "Hold it.", nothing: "Nothing.", loading: "Wait." }}
        onDone={onDone}
        onCancel={vi.fn()}
      />,
    );
    await expect.poll(() => capture.running).toBe(true);
    let side = shown;
    clock.eachRead((read) => void capture.turn(side, read));
    const shoot = async (lines: typeof PLAIN) => {
      capture.still = { lines: [...lines], barcodes: [], pages: 1, pagesRead: 1 };
      const canvas = Object.assign(document.createElement("canvas"), { width: 40, height: 40 });
      canvas.getContext("2d")!.fillRect(0, 0, 40, 40);
      capture.photo = canvas.toDataURL("image/jpeg").split(",")[1]!;
      await userEvent.click(button("Take Photo"));
    };
    return { onDone, turnTo: (next: typeof side) => void (side = next), shoot };
  };
  const shownFields = () => document.querySelector("[data-scan-fields]")?.textContent ?? "";

  test("the panel's heading hands the scan to the food's reader: its photo, then its front read live, one draft", async () => {
    // Two rows alone, before the heading is in view, fill a medicine's name and strength.
    const { onDone, turnTo, shoot } = await start(rows([{ text: "Calcium 260mg" }, { text: "Iron 8mg" }]));
    await expect.poll(shownFields).toMatch(/260 ?mg/);
    // Its last rows are never in view: only a photo is sure of the rest, and no whole panel takes it by itself.
    turnTo(
      rows(
        PLAIN.slice(
          0,
          PLAIN.findIndex(({ text }) => text.startsWith("Potassium")),
        ),
      ),
    );
    await expect.poll(cue).toBe("photo");
    expect(shownFields()).not.toMatch(/260|Calcium/);
    expect(shownFields()).toContain("Nutrition Facts");
    expect(document.body.textContent).not.toContain("Looking for words");
    expect(document.querySelector("[data-scan-band]")?.textContent).toContain("Nutrition Facts");
    // The heading lost in the photo's glare: it is still the panel that was asked for.
    await shoot(PLAIN.slice(1));
    await expect.poll(cue).toBe("front");
    turnTo({ lines: FRONT.map(({ text, box }) => ({ text, height: box!.height * 200 })) });
    await expect.poll(cue).toBe("enough");
    expect(shownFields()).toContain("Crunch");
    await userEvent.click(button("Done"));
    await expect.poll(() => onDone.mock.calls.length).toBe(1);
    const [first] = onDone.mock.calls[0]![0].readings;
    expect(first?.kind).toBe("food");
    expect((first as { draft: ScannedNutrition }).draft).toMatchObject({
      name: { text: "Crunch", rows: ["OAT & HONEY", "CRUNCH"] },
      calories: { amount: 230 },
      nutrients: { protein: { amount: 3.5 } },
    });
  });

  const front = { lines: FRONT.map(({ text, box }) => ({ text, height: box!.height * 200 })) };
  const draftOf = (onDone: { mock: { calls: [ScanFound<"medicine" | "food">][] } }) =>
    (onDone.mock.calls[0]![0].readings[0] as { draft: ScannedNutrition }).draft;

  test("a panel the camera reads whole takes no photo, and asks for its front alone", async () => {
    const { onDone, turnTo } = await start(rows(PLAIN));
    await expect.poll(cue).toBe("front");
    expect(document.querySelector("[data-scan-band]")?.textContent).toContain("Nutrition Facts read.");
    turnTo(front);
    await expect.poll(cue).toBe("enough");
    await userEvent.click(button("Done"));
    await expect.poll(() => onDone.mock.calls.length).toBe(1);
    const [[found] = []] = onDone.mock.calls;
    expect(found?.pictures).toBeUndefined();
    expect(draftOf(onDone)).toMatchObject({ name: { text: "Crunch" }, calories: { amount: 230 } });
    expect(JSON.stringify(draftOf(onDone))).not.toContain("doubt");
  });

  test("a whole panel held still is photographed at once: the box says what to do, counts to the photo, and says it is taken", async () => {
    const sign = () => document.querySelector("[data-scan-sign]")?.textContent;
    const count = () => document.querySelector("[data-scan-count]")?.getAttribute("data-scan-count");
    const canvas = Object.assign(document.createElement("canvas"), { width: 40, height: 40 });
    canvas.getContext("2d")!.fillRect(0, 0, 40, 40);
    capture.photo = canvas.toDataURL("image/jpeg").split(",")[1]!;
    capture.still = { lines: [...PLAIN], barcodes: [], pages: 1, pagesRead: 1 };
    let answer = () => {};
    capture.photoWait = new Promise((resolve) => (answer = resolve));
    // Rows the moving camera never reads, and the panel's end out of view.
    const unread = PLAIN.slice(0, 9);
    const { turnTo } = await start(rows(unread));
    await expect.poll(sign).toBe("Show the whole panel");
    expect(capture.photos).toBe(0);
    turnTo(rows([...unread, { text: "Ingredients: made-up oats, honey" }, { text: "made-up words" }]));
    await expect.poll(() => capture.photos).toBe(1);
    await expect.poll(count).toBe("1");
    expect(sign()).toBeUndefined();
    const buzzes = capture.buzzes;
    capture.shoots();
    await expect.poll(count).toBe("shot");
    expect(capture.buzzes).toBe(buzzes + 1);
    // The check goes, and the phone is still at it: nothing asks for what was just done.
    await expect.poll(count).toBeUndefined();
    expect(sign()).toBeUndefined();
    answer();
    await expect.poll(sign).toBe("Turn to the front");
    turnTo(front);
    await expect.poll(sign).toBeUndefined();
  });

  test("a front shown before its panel names the food, and isn't asked for again", async () => {
    const { onDone, turnTo } = await start(front);
    await clock.passes(1500);
    turnTo(rows(PLAIN));
    await expect.poll(cue).toBe("enough");
    await userEvent.click(button("Done"));
    await expect.poll(() => onDone.mock.calls.length).toBe(1);
    expect(draftOf(onDone).name?.text).toBe("Crunch");
  });

  test("a slogan on a side, seen before the panel, is no front: it is asked for still", async () => {
    const { turnTo } = await start({ lines: [{ text: "SO GOOD YOU GRIN", height: 20 }] });
    await clock.passes(1500);
    turnTo(rows(PLAIN));
    await expect.poll(cue).toBe("front");
    turnTo(front);
    await expect.poll(cue).toBe("enough");
    expect(shownFields()).toContain("Crunch");
  });

  test("a panel's photo taken again with its heading lost is that panel's", async () => {
    const { onDone, shoot } = await start(rows([]), "nutrition");
    await expect.poll(cue).toBe("photo");
    await shoot(PLAIN.slice(1));
    await expect.poll(() => onDone.mock.calls.length).toBe(1);
    expect(draftOf(onDone)).toMatchObject({ calories: { amount: 230 } });
  });

  test("a front nobody knows a name on ends its step all the same, with no name given", async () => {
    const { onDone, turnTo } = await start(rows(PLAIN));
    await expect.poll(cue).toBe("front");
    turnTo({
      lines: [
        { text: "MADE-UP SMILES", height: 20 },
        { text: "so good you grin", height: 8 },
      ],
    });
    await expect.poll(cue).toBe("enough");
    await userEvent.click(button("Done"));
    await expect.poll(() => onDone.mock.calls.length).toBe(1);
    expect(draftOf(onDone).name?.text).toBe("");
  });

  test("a supplement's panel that prints calories and protein stays the medicine reader's", async () => {
    await start(rows(POWDER));
    await expect.poll(shownFields).toContain("Ingredients");
    expect(shownFields()).not.toContain("Nutrition Facts");
    expect(document.querySelector("[data-scan-band]")?.textContent).toContain("Supplement Facts");
  });
});

import type { DeviceOptions } from "../../../test/device";

import { SCAN_LABELS } from "@caretook/data/scan-labels";
import { FRONT, PLAIN } from "@caretook/data/scan-nutrition";
import { MEDICATION_PAGES, OTHER_PAGES } from "@caretook/data/scan-pages";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { applyLanguage } from "~/lib/i18n/language";
import { clearFlagOverrides, setFlagOverride } from "~/lib/app-shell/flags";
import { draftState } from "~/lib/assistant/quickEntryDraft";
import { closeQuickEntry, openQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { clearUndo } from "~/lib/medications/passUndo";
import { dropDisplaysAside } from "~/lib/scan/displayQueue";
import { heldScan } from "~/lib/scan/scanHandover";
import { dropWaitingScans } from "~/lib/scan/waitingScans";
import { FORM, field, LIST, MEDICATION_ROUTES, world } from "~/routes/app/groups/medications/medicationWorld";
import { encoded } from "../../../test/encoded";
import { renderWithDevice } from "../../../test/device";
import { TEST_GROUP, TEST_USER } from "../../../test/fixtures";
import { found, waitUntil } from "../../../test/found";
import { pasteText } from "../../../test/pasteText";
import { PROBE } from "../../../test/probe";
import { scanClock } from "../../../test/scanClock";
import { capture, onPhone } from "../../../test/standInCapture";
import { fieldsRead, scanCue, turnLabel } from "../../../test/turnLabel";
import { changePage, withPageChange } from "./pageChange.fixture";

vi.mock("@capacitor/core", () => import("../../../test/standInCapture"));
vi.mock("@capacitor/app", () => import("../../../test/standInCapture"));
vi.mock("capacitor-secure-storage-plugin", () => import("../../../test/emptyKeychain"));
// The phone's SQLite: the browser's, which has the same class.
vi.mock("@powersync/capacitor", async () => ({
  PowerSyncDatabase: (await import("@powersync/web")).PowerSyncDatabase,
}));

// Jot's lines: whatever is pasted, picked or scanned is one line under its box,
// read the likeliest way, and nothing is written before its own Check or Add note. What each label and page
// says is the rules' own tests' (packages/data/src/domain/scan).

const LABEL = SCAN_LABELS.find((one) => one.id === "A")!;
const TABLE = MEDICATION_PAGES.find((one) => one.id === "TablePasted")!;
const WORDS = OTHER_PAGES.find((one) => one.id === "Words")!;
/** Two people a credential proves, each with a phone. */
const TEAM = [
  "Ines Sample, DO",
  "Neurology",
  "555-555-0102",
  "",
  "Robin Placeholder, PA-C",
  "555-555-0103",
].map((text) => ({ text }));

const open = async (options: Partial<DeviceOptions> = {}) => {
  onPhone();
  const device = await renderWithDevice({
    route: withPageChange(MEDICATION_ROUTES),
    url: LIST,
    frame: true,
    role: "caretaker",
    fixtures: [world()],
    ...options,
  });
  // A reader's frame has no Jot button: the sheet is opened as its shortcut does.
  if (options.role === "viewer") {
    await expect.element(page.getByText(/· reader/)).toBeVisible();
    openQuickEntry();
  } else await userEvent.click(page.getByRole("button", { name: "Jot", exact: true }));
  await expect.element(sheet()).toBeVisible();
  // The box takes the focus only once the opening is over: a tap sooner than that would lose its own to it.
  await expect.poll(() => document.activeElement === box().query()).toBe(true);
  return device;
};
const sheet = () => page.getByRole("dialog", { name: "Jot" });
const box = () => sheet().getByRole("textbox", { name: "What happened?" });
const scanButton = () => page.getByRole("button", { name: "Scan a label, a list or a report" });
const all = () => [...document.querySelectorAll<HTMLElement>("[data-quick-line]")];
/** What every line is, the newest first. */
const lines = () => all().map((one) => one.dataset.quickLine);
/** A line's title and what is under it; a strength's space that doesn't break as a plain one. */
const says = (at = 0) =>
  ["name", "under"].map((part) =>
    all()
      [at]?.querySelector(`[data-scan-item-${part}]`)
      ?.textContent?.replace(/\u00a0/g, " "),
  );
const inLine = (name: string | RegExp, at = 0) =>
  page.elementLocator(all()[at]!).getByRole("button", { name, exact: typeof name === "string" });
/** A line's step is up: its check, or a note's. */
const step = () => document.querySelector<HTMLElement>("[data-scan-review], [data-quick-note]");
/**
 * Opens a line's check or step by its row, the one way to it. After the scanner's Done it opens by itself
 * (one walk through what waits): then there is nothing to tap.
 */
const check = async (at = 0) => {
  const what = await found(
    () => step() ?? all()[at]?.querySelector<HTMLButtonElement>("[data-scan-item-open]:enabled"),
  );
  if (what.matches("[data-scan-item-open]")) await userEvent.click(page.elementLocator(what));
  await found(step);
};
/** Leaves the step that is up (the one the scanner's Done opened) by its Cancel: back in Jot's list. */
const cancelStep = async () => {
  await userEvent.click(page.elementLocator(await found(step)).getByRole("button", { name: "Cancel" }));
  await expect.poll(step).toBeNull();
};
/** A note's line, added from its step. */
const addNote = async (at = 0, name = "Add note") => {
  await check(at);
  await userEvent.click(page.getByRole("button", { name, exact: true }));
};
/** "Read as" is in a note's step, and the last line of every check. */
const readAs = async (kind: string, at = 0) => {
  await check(at);
  await userEvent.click(
    page.elementLocator(await found(step)).getByRole("button", { name: /^Read (as|it another way)/ }),
  );
  const item = await found(() => page.getByRole("menuitemradio", { name: kind, exact: true }).query());
  await userEvent.click(item);
};
const paste = async (rows: readonly { text: string }[]) =>
  pasteText(rows.map(({ text }) => text).join("\n"), await found(() => box().query()));
const review = () => document.querySelector("[data-scan-review]");
const aspirinTick = () => page.getByRole("checkbox", { name: /^Add Aspirin 81 mg/ });
const inReview = (name: string | RegExp) =>
  page.getByRole("button", { name, exact: typeof name === "string" });
/** A label held before the camera until its fields are read, then Done. */
const scanLabel = async (label: Parameters<typeof turnLabel>[1] = LABEL, fields = 8) => {
  await userEvent.click(scanButton());
  await expect.poll(() => capture.running).toBe(true);
  await turnLabel(fields, label);
  // Jot's full screen has a Done of its own under the scan's.
  await userEvent.click(
    page
      .elementLocator(await found(() => document.querySelector("[data-scan-screen]")))
      .getByRole("button", { name: "Done" }),
  );
};
/** A picture file: what it says is `capture.still`. */
const photo = () => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 40;
  canvas.getContext("2d")!.fillRect(0, 0, 40, 40);
  return new File([encoded(canvas)], "photo.png", { type: "image/png" });
};
/** A photo of these lines, picked on the scan's screen. */
const scanPhoto = async (lines: readonly { text: string }[]) => {
  await userEvent.click(scanButton());
  capture.still = { lines: [...lines], barcodes: [], pages: 1, pagesRead: 1 };
  const files = new DataTransfer();
  files.items.add(photo());
  const input = await found(() => document.querySelector<HTMLInputElement>("[data-scan-photo]"));
  input.files = files.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
};
/** A button of the scan's own screen: full Jot has a Done of its own under it. */
const inScan = (name: string) =>
  page
    .elementLocator(document.querySelector("[data-scan-screen]")!)
    .getByRole("button", { name, exact: true });
/** A photo of a page, read, and Done: back in Jot with its line. */
const scanPage = async (lines: readonly { text: string }[]) => {
  await scanPhoto(lines);
  await found(() => document.querySelector("[data-scan-kept]"));
  await userEvent.click(inScan("Done"));
};
const fieldSays = (label: string) =>
  [...document.querySelectorAll("[data-scan-field]")].find((one) => one.textContent.startsWith(label))
    ?.textContent ?? "";
/** Everything the browser keeps beyond memory, and the page's history state. */
const kept = () => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, history.state]);

beforeEach(() => {
  capture.reset();
  scanClock();
});
afterEach(() => {
  clearUndo();
  closeQuickEntry();
  dropWaitingScans();
  dropDisplaysAside();
});

describe("Jot's lines", () => {
  // flow1 (2026-12-24): a note that names a medicine was shown as a label, sure.
  test("too little of a label only may be one: a photo, kept as its line at once and never shown as read for sure, a live scan with neither strength nor directions, and a text; a text that shows more is one", async () => {
    await open();
    await scanPhoto([{ text: "Aspirin 81 mg tablet" }, { text: "Take 1 tablet daily" }]);
    await found(() => document.querySelector("[data-scan-kept]"));
    expect(document.querySelectorAll('[data-scan-field="read"]')).toHaveLength(0);
    await userEvent.click(inScan("Done"));
    await expect.poll(lines).toEqual(["medicationLabel"]);
    await expect.poll(() => all()[0]?.dataset.quickMaybe).toBe("");
    await cancelStep();

    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    await expect
      .poll(() => (capture.show({ lines: [{ text: "ASPIRIN" }, { text: "QTY: 30" }] }), fieldsRead()))
      .toBeGreaterThan(0);
    await userEvent.click(inScan("Done"));
    await expect.poll(lines).toEqual(["medicationLabel", "medicationLabel"]);
    await expect.poll(() => all()[0]?.dataset.quickMaybe).toBe("");
    await cancelStep();

    await paste([{ text: "Aspirin 81 mg tablet" }, { text: "Take 1 tablet daily" }]);
    await expect.poll(() => lines().length).toBe(3);
    await expect.poll(() => all()[0]?.dataset.quickMaybe).toBe("");
    await paste([
      { text: "Aspirin 81 mg tablet" },
      { text: "Take 1 tablet daily" },
      { text: "QTY: 30" },
      { text: "RX# 4420917" },
    ]);
    await expect.poll(lines).toEqual(Array.from({ length: 4 }, () => "medicationLabel"));
    await expect.poll(() => all()[0]?.dataset.quickMaybe).toBeUndefined();
  });

  // flow1 (2026-12-24): a message and a visit summary that named medicines were notes with no way to their list.
  test("a note that names two or more listed medicines offers them as a list in one tap, none ticked, asked one after the other but for the one the group has; words that name none offer nothing", async () => {
    await open();
    await paste(OTHER_PAGES.find((one) => one.id === "VisitNote")!.lines);
    await expect.poll(lines).toEqual(["note"]);
    // The offer is in the note's step, with its other ways on.
    await check();
    const offer = await found(() => document.querySelector<HTMLElement>("[data-quick-offer]"));
    await userEvent.click(page.elementLocator(offer));
    await found(review);
    await expect.poll(() => document.querySelector("[data-scan-leads]")?.textContent).toBe("2 to check");
    // The one the group has is no third question: it stands folded.
    expect(document.querySelector("[data-scan-here]")?.textContent).toContain("Lisinopril");
    expect(document.querySelector("[data-scan-at]")?.textContent).toBe("1 of 2");
    expect(
      document.querySelectorAll<HTMLInputElement>('[data-scan-row] input[type="checkbox"]:checked'),
    ).toHaveLength(0);
    // Its own line stays the note, to add as one: the medicines are a line of their own while they are checked,
    // and Cancel leaves the note as it was, the offer with it.
    await expect.poll(lines).toEqual(["medicationList", "note"]);
    // Asked for as medicines, it offers no other way to read it.
    const listCheck = page.elementLocator(await found(review));
    expect(listCheck.getByRole("button", { name: /^Read (as|it another way)/ }).elements()).toHaveLength(0);
    await userEvent.click(inReview("Cancel"));
    await expect.poll(lines).toEqual(["note"]);
    await check();
    await expect.element(page.getByRole("button", { name: "Add note", exact: true })).toBeVisible();
    expect(document.querySelector("[data-quick-offer]")).not.toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Cancel", exact: true }));
    // Words that name no medicine offer nothing.
    await paste(WORDS.lines);
    await expect.poll(lines).toEqual(["note", "note"]);
    await check();
    expect(document.querySelector("[data-quick-offer]")).toBeNull();
    await cancelStep();

    // The first note's offer again, answered: one question after the other, and then none.
    await check(1);
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector<HTMLElement>("[data-quick-offer]"))),
    );
    await found(review);
    const at = () => document.querySelector("[data-scan-at]")?.textContent;
    const leaveOut = async () =>
      userEvent.click(
        page.elementLocator(
          await found(() => document.querySelector<HTMLElement>("[data-scan-now] [data-scan-leave-out]")),
        ),
      );
    expect(at()).toBe("1 of 2");
    expect(document.querySelector("[data-scan-now]")?.textContent).toContain("Warfarin");
    await leaveOut();
    await expect.poll(at).toBe("2 of 2");
    expect(document.querySelector("[data-scan-now]")?.textContent).toContain("Tylenol");
    await leaveOut();
    await expect.poll(() => document.querySelector("[data-scan-now]")).toBeNull();
  });

  test("a note still being written stays at work, and takes no second press", async () => {
    const device = await open();
    const notes = async () =>
      (await device.query("SELECT id FROM timeline_entry WHERE kind = 'note' AND deleted_at IS NULL", []))
        .length;
    const before = await notes();
    await paste(WORDS.lines);
    await paste([{ text: "A second made-up thought" }, { text: "on two rows of its own" }]);
    await expect.poll(lines).toEqual(["note", "note"]);
    // The note's write is held: its line is at work (B-3728).
    const { drizzle } = device.db;
    const real = drizzle.transaction.bind(drizzle);
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    vi.spyOn(drizzle, "transaction").mockImplementation(async (run, config) => {
      await held;
      return real(run, config);
    });
    await check();
    const add = page.getByRole("button", { name: "Add note", exact: true }).element() as HTMLButtonElement;
    add.click();
    await expect.poll(() => add.disabled).toBe(true);
    // Still at work: its button hasn't come back for a second press.
    add.click();
    release();
    await expect.poll(notes).toBe(before + 1);
    await expect.poll(step).toBeNull();
    expect(await notes()).toBe(before + 1);
  });

  test("the medicines a note names, ticked and then cancelled, wait on their line as they were left", async () => {
    await open();
    await paste(OTHER_PAGES.find((one) => one.id === "VisitNote")!.lines);
    await check();
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector<HTMLElement>("[data-quick-offer]"))),
    );
    await found(review);
    const ticks = () =>
      document.querySelectorAll<HTMLInputElement>('[data-scan-row] input[type="checkbox"]:checked').length;
    await userEvent.click(
      page.elementLocator(
        await found(() =>
          document.querySelector<HTMLElement>('[data-scan-ask$="-row"] [data-scan-answer="yes"]'),
        ),
      ),
    );
    await expect.poll(ticks).toBe(1);
    // Cancel asks nothing, for nothing is lost: the line stays, its tick with it.
    await userEvent.click(inReview("Cancel"));
    await expect.poll(review).toBeNull();
    await expect.poll(lines).toEqual(["medicationList", "note"]);
    await check();
    await found(review);
    await expect.poll(ticks).toBe(1);
  });

  test("a pasted list is a line and leaves the box as it was; its check left with Cancel keeps its ticks, and saves it there, with Undo on the line", async () => {
    const device = await open();
    const aspirin = () =>
      device.query("SELECT id FROM medication WHERE name = 'Aspirin' AND deleted_at IS NULL", []);
    await userEvent.fill(box(), "walked to the park");
    expect(document.querySelector('[data-placement="center"]')).not.toBeNull();
    await paste(TABLE.lines);
    await expect.poll(lines).toEqual(["medicationList"]);
    expect(says()).toEqual(["Medication list", "3 medications"]);
    // Jot is the whole screen now, and what was typed came through it.
    expect(document.querySelector('[data-placement="full"]')).not.toBeNull();
    expect((box().element() as HTMLTextAreaElement).value).toBe("walked to the park");
    expect(await aspirin()).toHaveLength(0);
    expect(kept()).not.toMatch(/aspirin/i);

    await check();
    // Its directions alone are missing: they hold no tick.
    await expect.element(aspirinTick()).toBeChecked();
    // Left with Cancel, it is as it was at the next look.
    const ticked = () => document.querySelectorAll('[data-scan-row="ticked"]').length;
    await expect.poll(ticked).toBe(1);
    await userEvent.click(aspirinTick());
    await expect.poll(ticked).toBe(0);
    await userEvent.click(inReview("Cancel"));
    await waitUntil(() => !review(), "back in Jot");
    await check();
    await waitUntil(() => !!review(), "the check again");
    expect(ticked()).toBe(0);
    await userEvent.click(aspirinTick());
    await userEvent.click(await found(() => inReview(/^Add 1 /).query()));
    await expect.poll(lines).toEqual(["added"]);
    expect(await aspirin()).toHaveLength(1);
    expect(all()[0]?.textContent?.replace(/\u00a0/g, " ")).toContain("Aspirin 81 mg added");
    // Said on the line: no toast, and Jot stays, the focus on the next scan.
    expect(document.querySelector("[data-toast]")).toBeNull();
    await expect.element(sheet()).toBeVisible();
    await expect.poll(() => document.activeElement).toBe(scanButton().element());

    // Its schedule to set is under the line, in its own card.
    const strip = () =>
      document.querySelector<HTMLElement>("[data-quick-line=added] li [data-schedule-strip]");
    await found(strip);

    // Undo takes it back, and the line waits as it was checked.
    await userEvent.click(inLine("Undo"));
    await expect.poll(lines).toEqual(["medicationList"]);
    expect(await aspirin()).toHaveLength(0);
    expect(strip()).toBeNull();
  });

  test("a scanned label is a row in Jot, its check opened by the scanner's Done; More details opens the form in Jot's place, left it is Jot with every line, and the check adds it", async () => {
    const device = await open();
    const lisinopril = () =>
      device.query("SELECT id FROM medication WHERE name = 'Lisinopril' AND deleted_at IS NULL", []);
    const before = (await lisinopril()).length;
    await paste(TABLE.lines);
    await scanLabel();
    await expect.poll(lines).toEqual(["medicationLabel", "medicationList"]);
    expect(says()).toEqual(["Lisinopril 10 mg", "Medicine label"]);
    // A whole label is one for sure.
    await expect.poll(() => all()[0]?.dataset.quickMaybe).toBeUndefined();
    await check();
    await userEvent.click(await found(() => document.querySelector("[data-scan-more]")));
    await expect.poll(() => device.location()).toBe(`${LIST}/new`);
    await expect.poll(() => field("name")?.value).toBe("Lisinopril");
    expect(FORM()?.querySelector('[data-scanned] [name="name"]')).not.toBeNull();
    expect(kept()).not.toMatch(/lisinopril/i);
    await expect.poll(lines).toEqual([]);
    // Left unsaved, the label's line is as it was.
    await userEvent.click(
      page.elementLocator(await found(FORM)).getByRole("button", { name: "Cancel", exact: true }),
    );
    await expect.poll(lines).toEqual(["medicationLabel", "medicationList"]);
    await check();
    // The group has it: its update is offered first, and adding a second stays.
    await userEvent.click(await found(() => inReview("Add as a new one").query()));
    // Who prescribed it is asked first, and may stay open.
    await userEvent.click(await found(() => inReview("Add medication").query()));
    await expect.poll(lines).toEqual(["added", "medicationList"]);
    expect((await lisinopril()).length).toBe(before + 1);
    expect(heldScan()).toBeNull();
  });

  /** A box's front, then its panel with an amount misread, till the scan asks for a photo; then that photo's lines. */
  const askedPhoto = async (photoSays: readonly string[]) => {
    const clock = scanClock();
    await open();
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    const front = {
      lines: ["Example", "Daily", "made up"].map((text, i) => ({ text, height: i < 2 ? 15 : 6 })),
    };
    const sure = ["Zinc 11 mg", "Iron 18 mg", "Biotin 30 mcg", "Iodine 150 mcg", "Selenium 55 mcg"];
    const panel = { lines: ["Supplement Facts", ...sure, "Manganese ,3 mg"].map((text) => ({ text })) };
    clock.eachRead((read) => void capture.turn(read < 10 ? front : panel, read));
    await expect.poll(scanCue).toBe("photo");
    // The box is put away: a camera that runs on after the photo finds nothing more of it.
    clock.eachRead(() => void capture.show());

    capture.still = { lines: photoSays.map((text) => ({ text })), barcodes: [], pages: 1, pagesRead: 1 };
    const files = new DataTransfer();
    files.items.add(photo());
    const input = await found(() => document.querySelector<HTMLInputElement>("[data-scan-photo]"));
    input.files = files.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  };

  test("a photo a box's scan asked for that reads as a list is one, and the box is what it reads as a label", async () => {
    await askedPhoto(TABLE.lines.map(({ text }) => text));
    await found(() => document.querySelector("[data-scan-kept]"));
    await userEvent.click(inScan("Done"));
    await expect.poll(lines).toEqual(["medicationList"]);
    await readAs("Medicine label");
    await expect.poll(() => review()?.textContent).toContain("Example Daily");
    expect(review()?.textContent).toContain("Manganese");
  });

  // B-5132: without its words the photo went to the devices' reader, and the box's reading with it.
  test.each([
    ["no words", []],
    ["a few words nobody takes", ["Blurred"]],
  ])(
    "a photo a box's scan asked for that gives %s is no device's: Skip photo checks what was read before it",
    async (_what, photoSays) => {
      await askedPhoto(photoSays);
      await expect
        .poll(() => document.querySelector("[data-scan-screen] [role=alert]")?.textContent)
        .toBeTruthy();
      expect(document.querySelector("[data-scan-kept]")).toBeNull();
      // The camera runs on, and the panel's photo is still asked for.
      expect([capture.running, scanCue()]).toEqual([true, "photo"]);
      await userEvent.click(inScan("Skip photo"));
      await found(review);
      expect(review()?.textContent).toContain("Example Daily");
      expect(review()?.textContent).toContain("Manganese");
      await cancelStep();
      await expect.poll(lines).toEqual(["medicationLabel"]);
    },
  );

  test("a label added from its check has its schedule to set on its line: Undo takes both away; More options opens the edit sheet at its schedule and Jot comes back after it; a tap sets it and ends the Undo", async () => {
    const device = await open();
    const added = async () => {
      await check();
      await userEvent.click(await found(() => inReview("Add medication").query()));
      await expect.poll(lines).toEqual(["added"]);
      return found(() =>
        document.querySelector<HTMLElement>("[data-quick-line=added] [data-schedule-strip]"),
      );
    };
    await scanLabel();
    await check();
    // The group has one: this is a second. The line keeps that answer.
    await userEvent.click(await found(() => inReview("Add as a new one").query()));
    await added();
    await userEvent.click(inLine("Undo"));
    await expect.poll(lines).toEqual(["medicationLabel"]);
    expect(document.querySelector("[data-quick-line] [data-schedule-strip]")).toBeNull();

    const id = (await added()).dataset.scheduleStrip!;
    await userEvent.click(
      await found(() => document.querySelector("[data-quick-line] [data-schedule-more]")),
    );
    await expect.poll(() => device.location()).toBe(`${LIST}/${id}/edit`);
    const form = await found(FORM);
    await expect.poll(() => document.activeElement).toBe(form.querySelector('[name="scheduleType"]:checked'));
    await userEvent.click(page.elementLocator(form).getByRole("button", { name: "Cancel", exact: true }));
    await expect.poll(lines).toEqual(["added"]);
    await expect.poll(() => device.location()).toBe(LIST);

    await userEvent.click(
      await found(() => document.querySelector('[data-quick-line=added] [data-pill="morning"]')),
    );
    await expect
      .poll(() =>
        device.query("SELECT json_extract(schedule, '$.type') AS type FROM medication WHERE id = ?", [id]),
      )
      .toEqual([{ type: "scheduled" }]);
    await expect.poll(() => document.querySelector("[data-quick-line=added] [data-quick-undo]")).toBeNull();
    expect(document.querySelector("[data-quick-line=added] [data-schedule-strip]")).not.toBeNull();
  });

  test("a schedule saved by the strip's More options ends its line's Undo too", async () => {
    const device = await open();
    await scanLabel();
    await check();
    await userEvent.click(await found(() => inReview("Add as a new one").query()));
    await check();
    await userEvent.click(await found(() => inReview("Add medication").query()));
    await found(() => document.querySelector("[data-quick-line=added] [data-quick-undo]"));
    await userEvent.click(
      await found(() => document.querySelector("[data-quick-line] [data-schedule-more]")),
    );
    const form = page.elementLocator(await found(FORM));
    await userEvent.click(form.getByRole("radio", { name: "As needed", exact: true }));
    await userEvent.click(form.getByRole("button", { name: "Save", exact: true }));
    await expect.poll(lines).toEqual(["added"]);
    await expect.poll(() => device.location()).toBe(LIST);
    await expect.poll(() => document.querySelector("[data-quick-line=added] [data-quick-undo]")).toBeNull();
  });

  // The save's own tags, conditions and contacts go back with it (B-3769): named to the server, never deleted here.
  test("More details saved, with a tag and the label's pharmacy as a new contact: its line says so in Jot, and its Undo takes all of it back, or says the contact stays once something else has used it", async () => {
    const device = await open();
    await paste(TABLE.lines);
    await scanLabel();
    const names = async () =>
      (
        await device.query<{ name: string }>(
          "SELECT name FROM provider WHERE deleted_at IS NULL ORDER BY name",
        )
      ).map((row) => row.name);
    const named = async () =>
      (await device.query("SELECT id FROM medication WHERE deleted_at IS NULL AND name = 'Lisinopril'"))
        .length;
    const tagged = async () =>
      (
        await device.query(
          `SELECT m.id FROM medication m JOIN record_tag r ON r.medication_id = m.id
           WHERE m.deleted_at IS NULL AND m.name = 'Lisinopril'`,
        )
      ).length;
    const [before, medicines] = [await names(), await named()];
    /** Saved from the form, as `first` left it: the contacts the save made. */
    const saved = async (first?: (form: HTMLElement) => void) => {
      await check();
      await userEvent.click(await found(() => document.querySelector("[data-scan-more]")));
      const form = await found(FORM);
      await expect.poll(() => field("name")?.value).toBe("Lisinopril");
      first?.(form);
      await userEvent.click(
        page.elementLocator(form).getByRole("button", { name: "Add medication", exact: true }),
      );
      // Its line says so in Jot, over the page Jot was on, with every other line.
      await expect.poll(lines).toEqual(["added", "medicationList"]);
      await expect.poll(() => device.location()).toBe(LIST);
      expect(all()[0]?.textContent).toContain("1 medication added");
      expect(await named()).toBe(medicines + 1);
      const made = (await names()).filter((name) => !before.includes(name));
      expect(made.length).toBeGreaterThan(0);
      return made;
    };

    await saved((form) =>
      // As the form's tag picker posts it, ahead of the form's own (empty) field.
      form.prepend(
        Object.assign(document.createElement("input"), {
          type: "hidden",
          name: "heldTags",
          value: JSON.stringify([{ name: "Made-up tag" }]),
        }),
      ),
    );
    expect(await tagged()).toBe(1);
    // As after the check's own Add: the medication goes, and the label waits again.
    await userEvent.click(inLine("Undo"));
    await expect.poll(lines).toEqual(["medicationLabel", "medicationList"]);
    expect(await tagged()).toBe(0);
    expect(await named()).toBe(medicines);
    await expect.poll(names).toEqual(before);
    // All of it went, so nothing is said to stay.
    expect(document.querySelector("[data-toast]")).toBeNull();

    const made = await saved();
    // Another medication filled at that pharmacy since.
    await device.db.powersync.execute(
      "INSERT INTO medication (id, group_id, name, pharmacy_id) SELECT 'filled-there', ?, 'Metformin', id FROM provider WHERE name = ?",
      [TEST_GROUP.id, made[0]],
    );
    await userEvent.click(inLine("Undo"));
    await expect.poll(lines).toEqual(["medicationLabel", "medicationList"]);
    // The medication went; what is used since stays, and the toast names it.
    expect(await named()).toBe(medicines);
    expect(await names()).toEqual([...before, ...made].sort());
    const said = await found(() => document.querySelector("[data-toast]"));
    expect(said.textContent).toContain(made[0]);
  });

  // The open form may itself have come from Jot, with a typed medicine's draft in its history entry: none of that
  // medicine fills what the label lacks (Codex, on wave 5).
  test("More details with the form already open under Jot, there with another medicine's draft, fills that form with nothing of the draft, and Cancel leaves it to Jot", async () => {
    onPhone();
    await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: `${LIST}/new`,
      state: {
        ...draftState({
          kind: "medication",
          name: "Aspirin",
          strength: "81 mg",
          form: null,
          directions: null,
        }),
        // The draft is its writer's: the person this device signs in.
        quickEntryDraftOwner: TEST_USER.id,
      },
      frame: true,
      role: "caretaker",
      fixtures: [world()],
    });
    await found(FORM);
    await expect.poll(() => field("strength")?.value).toBe("81 mg");
    openQuickEntry();
    await expect.element(sheet()).toBeVisible();
    // The label as printed, but for its strength.
    await scanLabel(
      { lines: LABEL.lines.map((line) => ({ ...line, text: line.text.replace(" 10 MG", "") })) },
      7,
    );
    await expect.poll(lines).toEqual(["medicationLabel"]);
    await check();
    await userEvent.click(await found(() => document.querySelector("[data-scan-more]")));
    await expect.poll(() => field("name")?.value).toBe("Lisinopril");
    expect(field("strength")?.value).toBe("");
    expect(heldScan()).toBeNull();
    // The form took the place of the one that was open, in history too: Cancel leaves it, to Jot (B-3729).
    await userEvent.click(
      page.elementLocator(await found(FORM)).getByRole("button", { name: "Cancel", exact: true }),
    );
    await expect.poll(FORM).toBeNull();
    await expect.poll(lines).toEqual(["medicationLabel"]);
  });

  test("Check all walks what waits; Skip and Cancel keep each as it stands", async () => {
    const device = await open();
    await paste(TEAM);
    await paste(TABLE.lines);
    await expect.poll(lines).toEqual(["medicationList", "contacts"]);
    await userEvent.click(sheet().getByRole("button", { name: "Check all", exact: true }));
    await expect.poll(() => review()?.textContent).toContain("1 of 2");
    await userEvent.click(inReview("Skip"));
    await expect.poll(() => review()?.textContent).toContain("2 of 2");
    await userEvent.click(await found(() => inReview("Add 2 contacts").query()));
    await expect.poll(lines).toEqual(["medicationList", "added"]);
    await waitUntil(() => !review(), "the walk over");
    expect(await device.query("SELECT id FROM medication WHERE name = 'Aspirin'", [])).toHaveLength(0);
    // One to check now: no button for several.
    expect(document.querySelector("[data-quick-check-all]")).toBeNull();
  });

  test("one filled button at a time: Check all, and the typed line's Save while there is one", async () => {
    await open();
    await paste(TEAM);
    await paste(TABLE.lines);
    const filled = () =>
      [...document.querySelectorAll("[data-quick-entry] .btn-primary")].map((button) => button.textContent);
    await expect.poll(filled).toEqual(["Check all"]);
    await userEvent.fill(box(), "walked to the park");
    await expect.poll(filled).toEqual(["Save"]);
    await userEvent.click(sheet().getByRole("button", { name: "Clear", exact: true }));
    await expect.poll(filled).toEqual(["Check all"]);
  });

  test("a check left with Cancel keeps its ticks for the next look", async () => {
    await open();
    await paste(TABLE.lines);
    await expect.poll(lines).toEqual(["medicationList"]);
    const ticked = () => document.querySelectorAll('[data-scan-row="ticked"]').length;
    await check();
    await expect.poll(ticked).toBe(1);
    await userEvent.click(await found(() => aspirinTick().query()));
    await expect.poll(ticked).toBe(0);
    await userEvent.click(inReview("Cancel"));
    await waitUntil(() => !review(), "back in Jot");
    await check();
    await waitUntil(() => !!review(), "the check again");
    expect(ticked()).toBe(0);
  });

  test("a page change under an open check leaves its row waiting with what was ticked and typed, and saves nothing", async () => {
    const device = await open();
    await paste(TABLE.lines);
    await expect.poll(lines).toEqual(["medicationList"]);
    const ticked = () => document.querySelectorAll('[data-scan-row="ticked"]').length;
    const medications = () => device.query("SELECT id FROM medication", []);
    const before = (await medications()).length;
    await check();
    await expect.poll(ticked).toBe(1);
    await userEvent.click(await found(() => aspirinTick().query()));
    await expect.poll(ticked).toBe(0);
    const name = () => document.querySelector<HTMLInputElement>('[data-scan-row-field="name"] input');
    await userEvent.click(await found(() => document.querySelector("[data-scan-value=name]")));
    // Typed and never left: the box still has the cursor.
    await userEvent.fill(await found(name), "Aspirin Sample");
    // The page changes under the check, as the browser's Back changes it.
    changePage(LIST.replace("/list", "/schedule"));
    await waitUntil(() => !document.querySelector("[data-quick-entry]"), "Jot closed");
    expect((await medications()).length).toBe(before);
    await userEvent.click(page.getByRole("button", { name: "Jot, 1 waiting", exact: true }));
    await check();
    await expect.poll(() => review()?.textContent).toContain("Aspirin Sample");
    expect(ticked()).toBe(0);
  });

  test("one pasted line is typing; more, in words no reader knows, are a note's line, one tap from saved, and Read as tries another way", async () => {
    const device = await open();
    const notes = () =>
      device.query("SELECT id FROM timeline_entry WHERE kind = 'note' AND deleted_at IS NULL", []);
    const before = (await notes()).length;
    const target = await found(() => box().query());
    const data = new DataTransfer();
    data.setData("text/plain", "Lisinopril 10 mg at 8am\n");
    const event = new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    // Left to the browser, which puts it in the box.
    expect(event.defaultPrevented).toBe(false);
    expect(lines()).toEqual([]);

    await paste(WORDS.lines);
    await expect.poll(lines).toEqual(["note"]);
    await readAs("Contacts");
    await expect.poll(() => says()[0]).toBe("No contacts found in this.");
    expect(says()[1]).toContain("It is still here as text.");
    await expect.element(page.getByRole("button", { name: "Add as a note", exact: true })).toBeVisible();
    await readAs("Note");
    await expect.poll(() => says()[0]).toBe("Note");
    await cancelStep();
    // Beside another line Jot stays, and the note's own line has its Undo.
    await paste(TEAM);
    await expect.poll(lines).toEqual(["contacts", "note"]);
    await addNote(1);
    await expect.poll(lines).toEqual(["contacts", "added"]);
    expect(await notes()).toHaveLength(before + 1);
    expect(kept()).not.toMatch(/six weeks/);
    await userEvent.click(inLine("Undo", 1));
    await expect.poll(lines).toEqual(["contacts", "note"]);
    expect(await notes()).toHaveLength(before);
  });

  test("a pasted note that is all Jot holds is a paste and one tap: Jot closes, its Undo in the toast", async () => {
    const device = await open();
    const notes = () =>
      device.query("SELECT id FROM timeline_entry WHERE kind = 'note' AND deleted_at IS NULL", []);
    const before = (await notes()).length;
    await paste(WORDS.lines);
    await expect.poll(lines).toEqual(["note"]);
    await addNote();
    await waitUntil(() => !document.querySelector("[data-quick-entry]"), "Jot closed");
    expect(await notes()).toHaveLength(before + 1);
    await userEvent.click(page.getByRole("button", { name: "Undo", exact: true }));
    await expect.poll(async () => (await notes()).length).toBe(before);
  });

  test("a photo of a page is a line, and Read as reads the same photo again", async () => {
    await open();
    await scanPage(TEAM);
    await expect.poll(lines).toEqual(["contacts"]);
    expect(says()).toEqual(["Contacts", "2 contacts"]);
    await readAs("Medication list");
    await expect.poll(() => says()[0]).toBe("No medications found in this.");
    expect(capture.read).toEqual(["picture"]);
  });

  test("a removed line comes back on Undo; while it waits a typed line saved or a tap outside leaves Jot open; Done closes it, and what waits is there again; removed, it stays gone once Jot closes", async () => {
    const device = await open();
    const notes = () =>
      device.query("SELECT id FROM timeline_entry WHERE kind = 'note' AND deleted_at IS NULL", []);
    const before = (await notes()).length;
    await paste(TEAM);
    await expect.poll(lines).toEqual(["contacts"]);
    await userEvent.click(inLine("Remove Contacts"));
    await expect.poll(lines).toEqual(["removed"]);
    // The X is gone with the line: the focus is on Undo, which says what it undoes, and then on the line.
    await expect.poll(() => document.activeElement).toBe(inLine("Undo").element());
    await expect.element(inLine("Undo")).toHaveAccessibleDescription("Contacts removed");
    await userEvent.click(inLine("Undo"));
    await expect.poll(lines).toEqual(["contacts"]);
    await expect.poll(() => document.activeElement).toBe(all()[0]?.querySelector("[data-scan-item-open]"));

    await userEvent.fill(box(), "walked to the park");
    await userEvent.click(sheet().getByRole("button", { name: "Save", exact: true }));
    await expect.poll(async () => (await notes()).length).toBe(before + 1);
    expect(device.location()).toBe(LIST);
    expect(lines()).toEqual(["contacts"]);
    expect((box().element() as HTMLTextAreaElement).value).toBe("");

    const done = await found(() => document.querySelector<HTMLElement>("[data-quick-done]"));
    const outside = await found(() => document.querySelector<HTMLElement>('[data-sheet="overlay"]'));
    let heard = 0;
    outside.addEventListener("click", () => heard++);
    // Until the opening's own guard against a double tap lets one through.
    await expect
      .poll(() => {
        for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"])
          outside.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0 }));
        return heard;
      })
      .toBeGreaterThan(0);
    await device.settle();
    await expect.element(sheet()).toBeVisible();
    await userEvent.click(done);
    await waitUntil(() => !document.querySelector("[data-quick-entry]"), "Jot closed");
    // Its button says one waits, and opens on it.
    await userEvent.click(page.getByRole("button", { name: "Jot, 1 waiting", exact: true }));
    await expect.poll(lines).toEqual(["contacts"]);
    await userEvent.click(inLine("Remove Contacts"));
    await expect.poll(lines).toEqual(["removed"]);
    await expect.poll(() => document.querySelector("[data-jot-waiting]")).toBeNull();
    closeQuickEntry();
    await waitUntil(() => !document.querySelector("[data-quick-entry]"), "Jot closed");
    openQuickEntry();
    await expect.element(sheet()).toBeVisible();
    expect(lines()).toEqual([]);
  });

  test.each(["a tap", "a key's click alone"])(
    "%s on a waiting line's x as Jot opens keeps the focus on its Undo",
    async (by) => {
      await open();
      await paste(TEAM);
      await expect.poll(lines).toEqual(["contacts"]);
      closeQuickEntry();
      await waitUntil(() => !document.querySelector("[data-quick-entry]"), "Jot closed");
      openQuickEntry();
      // In the opening's own turn, before the frame in which the box is given the focus once more.
      const x = inLine("Remove Contacts").element() as HTMLElement;
      if (by === "a tap") x.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
      x.click();
      await expect.poll(lines).toEqual(["removed"]);
      // The iPhone's box is given the focus two frames and a timer on, and once more a frame after.
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
      for (let frames = 0; frames < 5; frames++) await frame();
      expect(document.activeElement).toBe(inLine("Undo").element());
    },
  );

  test("on Android a pasted photo waits for the reader's notice", async () => {
    localStorage.removeItem("caretook.readerNotice");
    await open();
    onPhone("android");
    capture.still = { lines: TEAM, barcodes: [], pages: 1, pagesRead: 1 };
    // One icon where the phone scans: the scan's own screen is where a file is picked.
    expect(document.querySelector("[data-quick-file]")).toBeNull();
    const files = new DataTransfer();
    files.items.add(photo());
    (await found(() => box().query())).dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: files, bubbles: true, cancelable: true }),
    );
    const start = await found(() => page.getByRole("button", { name: "Start scanning" }).query());
    expect(capture.read).toEqual([]);
    await userEvent.click(start);
    // A picked photo is a document, whatever its words.
    await expect.poll(lines).toEqual(["paperwork"]);
    expect(capture.read).toEqual(["picture"]);
  });

  test("isn't there for a viewer", async () => {
    await open({ role: "viewer", route: PROBE, url: `/app/groups/${TEST_GROUP.id}/contacts`, fixtures: [] });
    await expect.element(box()).toBeVisible();
    await expect.poll(() => capture.starts).toBe(0);
    expect(scanButton().query()).toBeNull();
    expect(document.querySelector("[data-quick-file]")).toBeNull();
  });
});

describe("one scan after another", () => {
  // The user, on the phone, 2026-12-24: "done, scan another doesn't work. it clears the data but doesn't start
  // the next scan correctly". Two bottles of one pharmacy share most of their words.
  const sibling = (drug: string, rx: string) => ({
    lines: LABEL.lines.map((line) =>
      line.text.startsWith("LISINOPRIL")
        ? { ...line, text: drug }
        : line.text.startsWith("Rx#")
          ? { ...line, text: `Rx# ${rx}` }
          : line,
    ),
  });

  test("Done, scan another keeps the bottle as a line and starts clean, and the next reads though most of its words were on the last: the same medicine at another strength, then another medicine from the same pharmacy; a kept line opens its check, and closing it is the scanner again", async () => {
    await open();
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    await turnLabel(8, LABEL);
    const starts = capture.starts;
    await userEvent.click(inScan("Done, scan another"));
    // It waits in Jot, the camera's screen stays, and the camera was never stopped.
    await expect.poll(lines).toEqual(["medicationLabel"]);
    // The box is the default one again, no kind named, and lists it as Jot's line says it.
    const keptRows = () =>
      [...document.querySelectorAll("[data-scan-kept]")].map((one) =>
        one.textContent?.replace(/\u00a0/g, " "),
      );
    expect(keptRows()).toEqual(["Lisinopril 10 mgMedicine label"]);
    expect(document.querySelector("[data-scan-kind]")).toBeNull();
    expect(document.querySelector("[data-scan-band]")?.textContent).toContain("Label kept.");
    expect(capture.running).toBe(true);
    expect(capture.starts).toBe(starts);
    expect(fieldsRead()).toBe(0);
    // The next bottle reads, with nothing of the last one in it.
    await turnLabel(8, sibling("LISINOPRIL 20 MG TABLET", "6104555"));
    expect(fieldSays("Name")).toContain("Lisinopril");
    expect(fieldSays("Strength")).toContain("20 mg");
    expect(fieldSays("Rx number")).toContain("6104555");
    expect(fieldSays("Rx number")).not.toContain("6104427");
    await userEvent.click(inScan("Done, scan another"));
    await expect.poll(lines).toEqual(["medicationLabel", "medicationLabel"]);
    await turnLabel(8, sibling("METFORMIN 500 MG TABLET", "6104666"));
    expect(fieldSays("Name")).toContain("Metformin");
    expect(fieldSays("Strength")).toContain("500 mg");
    expect(fieldSays("Rx number")).toContain("6104666");
    await userEvent.click(inScan("Done, scan another"));
    await expect.poll(lines).toEqual(["medicationLabel", "medicationLabel", "medicationLabel"]);

    await userEvent.click(page.elementLocator(await found(() => document.querySelector("[data-scan-kept]"))));
    await found(review);
    expect(document.querySelector("[data-scan-screen]")).toBeNull();
    await userEvent.click(inReview("Cancel"));
    await found(() => document.querySelector("[data-scan-screen]"));
    expect(keptRows()).toHaveLength(3);
    await userEvent.click(inScan("Done"));
    await waitUntil(() => !document.querySelector("[data-scan-screen]"), "the scan to close");
    expect([0, 1, 2].map((at) => says(at)[0])).toEqual([
      expect.stringContaining("Metformin"),
      expect.stringContaining("Lisinopril 20"),
      expect.stringContaining("Lisinopril 10"),
    ]);
  });

  // The user, on the phone, 2026-12-27: "keep scanning shouldn't clear what was read. Start over should".
  test("Keep scanning takes nothing away and is another turn, over in its own time; Done right after one hands over what was read", async () => {
    await open();
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    await turnLabel(8, LABEL);
    await found(() => document.querySelector("[data-scan-resting]"));
    await userEvent.click(inScan("Keep scanning"));
    await expect.poll(() => capture.held).toBe(false);
    await expect.poll(scanCue).not.toBe("enough");
    // Another turn, with a stop of its own.
    await turnLabel(8, LABEL);
    expect(fieldSays("Name")).toContain("Lisinopril");
    await found(() => document.querySelector("[data-scan-resting]"));
    const read = fieldsRead();
    await userEvent.click(inScan("Keep scanning"));
    await expect.poll(() => capture.held).toBe(false);
    await expect.poll(scanCue).not.toBe("enough");
    // As the iPhone says it, for a scan that reads on: nothing in view yet. Then a side with none of it.
    capture.show();
    for (let look = 0; look < 10; look++) {
      capture.turn(
        { lines: [{ text: "KEEP OUT OF REACH OF CHILDREN" }, { text: "STORE AT ROOM TEMP" }] },
        look,
      );
      await new Promise(requestAnimationFrame);
      expect(fieldsRead()).toBe(read);
    }
    await userEvent.click(inScan("Done"));
    await expect.poll(lines).toEqual(["medicationLabel"]);
    expect(says(0)[0]).toContain("Lisinopril 10");
    expect(document.querySelector("[data-scan-screen]")).toBeNull();
  });

  // The user, on the phone, 2026-12-27: "It just decided the bottle was a list after I pushed the "keep scanning"
  // button. That should never happen".
  test("a bottle stays a bottle after Keep scanning, whatever its words look like, until the next scan", async () => {
    await open();
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    const kind = () => document.querySelector("[data-scan-kind]")?.getAttribute("data-scan-kind");
    await turnLabel(8, LABEL);
    await found(() => document.querySelector("[data-scan-resting]"));
    await userEvent.click(inScan("Keep scanning"));
    await expect.poll(() => capture.held).toBe(false);
    // Words a list's reader claims: as the first thing in view they are a list after some five looks (below).
    const kinds = new Set<string | null | undefined>();
    for (let look = 0; look < 20; look++) {
      capture.turn(TABLE, look);
      await new Promise(requestAnimationFrame);
      kinds.add(kind());
    }
    expect([...kinds]).toEqual(["label"]);

    await userEvent.click(inScan("Start over"));
    let look = 0;
    await expect.poll(() => (capture.turn(TABLE, look++), kind())).toBe("page");
  });

  // The user, 2026-12-26: "photos should always go straight to more scanning for lists, like devices" (B-4041).
  describe("a page's photo", () => {
    const rows = () =>
      [...document.querySelectorAll<HTMLElement>("[data-scan-screen] [data-scan-item]")].map((one) =>
        one.querySelector("[data-display-photo=reading]") ? "reading" : "read",
      );
    /** The next photo's words wait for the call this gives back. */
    const hold = () => {
      let go = () => {};
      capture.readWait = new Promise<void>((done) => (go = done));
      return () => go();
    };
    const pick = async (from = "[data-scan-photo]") => {
      const files = new DataTransfer();
      files.items.add(photo());
      const input = await found(() => document.querySelector<HTMLInputElement>(from));
      input.files = files.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    };
    const start = async (of: readonly { text: string }[]) => {
      await open();
      await userEvent.click(scanButton());
      await expect.poll(() => capture.running).toBe(true);
      capture.still = { lines: [...of], barcodes: [], pages: 1, pagesRead: 1 };
    };

    test("is a row at once and the camera runs on: a second is taken while the first is read, and Done opens the check when it is", async () => {
      const first = hold();
      await start(TABLE.lines);
      const starts = capture.starts;
      await pick();
      await expect.poll(rows).toEqual(["reading"]);
      expect(document.querySelector("[data-scan-band]")?.textContent).toContain("Got it");
      expect([capture.running, capture.held]).toEqual([true, false]);
      // Kept: Done leads, and the way to the next is beside it.
      await userEvent.click(inScan("Done, scan another"));
      await expect.element(inScan("Take Photo")).toBeEnabled();
      // From the phone's photos it is the same one way.
      await pick("[data-scan-file]");
      await expect.poll(rows).toEqual(["reading", "reading"]);
      // They are read in turn: the first's words come, the second's not yet.
      await expect.poll(() => capture.read.length).toBe(1);
      const second = hold();
      first();
      await expect.poll(rows).toEqual(["reading", "read"]);
      // The camera never stopped or was held meanwhile, and nothing waits on a tap.
      expect([capture.running, capture.held, capture.starts]).toEqual([true, false, starts]);

      // Done: what is read is checked first, then the other by itself once it is read.
      await userEvent.click(inScan("Done"));
      await found(review);
      expect(document.querySelector("[data-scan-step]")?.textContent).toBe("1 of 2");
      await userEvent.click(inReview("Skip"));
      await expect.poll(review).toBeNull();
      second();
      await expect.poll(() => document.querySelector("[data-scan-step]")?.textContent).toBe("2 of 2");
      await userEvent.click(inReview("Cancel"));
      // The one from the phone's photos is a file, so a document; the one just taken is only read.
      await expect.poll(lines).toEqual(["paperwork", "medicationList"]);
    });

    test("taken with the phone's own camera once this one stopped, it is just kept all the same", async () => {
      await start(TABLE.lines);
      capture.end("failed");
      await expect.element(page.getByText(/^The camera stopped/)).toBeVisible();
      await pick();
      await expect.poll(rows).toEqual(["read"]);
      await expect.element(inScan("Done, scan another")).toBeEnabled();
      const lead = document.querySelector("[data-scan-primary]");
      expect(lead?.getAttribute("data-scan-way")).toBe("done");
    });

    test("read after Done, its check never opens over what the person opened since", async () => {
      const go = hold();
      await start(TABLE.lines);
      await pick();
      await expect.poll(rows).toEqual(["reading"]);
      await userEvent.click(inScan("Done"));
      await waitUntil(() => !document.querySelector("[data-scan-screen]"), "the scan to close");
      // The wait shows the photo itself in Jot's list, not an empty screen.
      await expect.poll(lines).toEqual(["reading"]);
      expect(document.querySelector("[data-quick-lines] [data-display-photo=reading]")).not.toBeNull();
      await userEvent.fill(box(), "walked to the park");
      go();
      await expect.poll(lines).toEqual(["medicationList"]);
      for (let frame = 0; frame < 3; frame++) await new Promise(requestAnimationFrame);
      expect(review()).toBeNull();
    });

    test("its x takes it out before it is read, with Undo; one the phone couldn't read says so in its row, is no note to add, and the camera runs on", async () => {
      const go = hold();
      await start(TABLE.lines);
      await pick();
      await expect.poll(rows).toEqual(["reading"]);
      await userEvent.click(inScan("Remove"));
      await expect.poll(rows).toEqual([]);
      await userEvent.click(inScan("Undo"));
      await expect.poll(rows).toEqual(["reading"]);
      go();
      await expect.poll(rows).toEqual(["read"]);

      // Another, and its words fail. One with no words is taken for a device's
      // (`quickEntryDisplay.browser.test.tsx`).
      await userEvent.click(inScan("Done, scan another"));
      capture.readWait = Promise.reject(new Error("A made-up fault"));
      capture.readWait.catch(() => {});
      await pick();
      const row = await found(() => document.querySelector("[data-scan-screen] [data-scan-item-failed]"));
      // Its picture stays, with no spinner: with several taken it shows which one.
      expect(row.querySelector("[data-display-photo=read] img")).not.toBeNull();
      expect(row.querySelector("[role=alert]")?.textContent).toBeTruthy();
      expect([capture.running, capture.held]).toEqual([true, false]);
      await userEvent.click(inScan("Done, scan another"));
      await expect.element(inScan("Take Photo")).toBeEnabled();
    });
  });
});

// The user, 2026-12-24: what it is looking at comes before any checkmarks. And 2026-12-25: "start with the
// \"bottle\" image as the default": one small outline, no kind asked, the kinds behind "Change".
describe("a label or a page", () => {
  const named = () => document.querySelector("[data-scan-kind]")?.getAttribute("data-scan-kind") ?? null;
  const lead = () => document.querySelector("[data-scan-primary]")?.getAttribute("data-scan-way");
  const outline = () => document.querySelector("[data-scan-outline]")?.getAttribute("data-scan-outline");
  const fields = () => document.querySelectorAll("[data-scan-field]").length;
  // The opening screen: each kind Jot reads, with its drawing and how (B-4045).
  const quiet = () => document.querySelector("[data-scan-guide]");
  /** "Change", then a tap on one of the kinds. */
  const say = async (is: "label" | "page") => {
    await userEvent.click(inScan("Change"));
    (
      await found(() => document.querySelector<HTMLInputElement>(`input[name="scan-kind"][value="${is}"]`))
    ).click();
    await waitUntil(() => !document.querySelector("[data-scan-kinds]"), "the kinds to go");
  };
  const start = async () => {
    await open();
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    await found(quiet);
  };

  test("opens on the small outline with one quiet line, no kind and no field; a bottle names itself and shows the fields; a camera that stopped has its Start over, before anything is seen and with a bottle in hand", async () => {
    await start();
    expect(named()).toBeNull();
    expect(outline()).toBe("small");
    expect(document.querySelector("[data-scan-kinds]")).toBeNull();
    expect(fields()).toBe(0);
    // What can't be used now is not there.
    expect(inScan("Done").query()).toBeNull();
    expect(lead()).toBe("photo");
    // Nothing wears a focus ring as it opens: the focus is on the screen itself.
    expect(document.activeElement).toBe(document.querySelector("[data-scan-screen]"));
    // m405 (a): the stopped camera said "Start over" and showed no such button where one scan follows another.
    capture.end("failed");
    await expect.element(page.getByText(/^The camera stopped/)).toBeVisible();
    await userEvent.click(inScan("Start over"));
    await expect.poll(() => capture.starts).toBe(2);
    await expect.poll(() => capture.running).toBe(true);
    await expect.poll(() => (capture.show(LABEL), named())).toBe("label");
    expect(fields()).toBeGreaterThan(5);
    expect(quiet()).toBeNull();
    // The outline does not move for a label.
    expect(outline()).toBe("small");
    // It never goes dark again by itself: the bottle turned away leaves the fields.
    capture.show();
    for (let frame = 0; frame < 3; frame++) await new Promise(requestAnimationFrame);
    expect(named()).toBe("label");
    capture.end("failed");
    await expect.element(page.getByText(/^The camera stopped/)).toBeVisible();
    await userEvent.click(inScan("Start over"));
    await expect.poll(() => capture.starts).toBe(3);
  });

  test("List or report by hand reads nothing; Label by hand reads what is in view; Start over forgets the choice, and a page seen then names itself, the outline out to it; Change, then Label, is the way back, and it stays", async () => {
    await start();
    await turnLabel(8, LABEL);
    await say("page");
    expect(named()).toBe("page");
    expect(outline()).toBe("page");
    capture.show(LABEL);
    for (let frame = 0; frame < 3; frame++) await new Promise(requestAnimationFrame);
    expect(fields()).toBe(0);
    expect(inScan("Done, scan another").query()).toBeNull();
    // The bottle held still says nothing new: what is in view is read all the same.
    await say("label");
    await expect.poll(fieldsRead).toBeGreaterThan(5);
    capture.end("failed");
    await userEvent.click(inScan("Start over"));
    await found(quiet);
    expect(named()).toBeNull();

    await expect.poll(() => capture.running).toBe(true);
    await expect.poll(() => (capture.show(TABLE), named())).toBe("page");
    expect(outline()).toBe("page");
    expect(fields()).toBe(0);
    expect(lead()).toBe("photo");
    await say("label");
    expect(named()).toBe("label");
    expect(outline()).toBe("small");
    // A tap wins and stays: the page isn't seen again in this scan.
    capture.show(TABLE);
    for (let frame = 0; frame < 3; frame++) await new Promise(requestAnimationFrame);
    expect(named()).toBe("label");
  });
});

describe("a food's package", () => {
  const shown = (rows: typeof PLAIN) => ({ lines: rows.map(({ text }) => ({ text })) });
  /** The running camera's own photo, of these rows. */
  const shoot = async (rows: typeof PLAIN) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 400;
    canvas.getContext("2d")!.fillRect(0, 0, 400, 400);
    // A read line's box is in the photo's pixels.
    const lines = rows.map(({ box, ...line }) => ({
      ...line,
      ...(box && {
        box: { x: box.x * 400, y: box.y * 400, width: box.width * 400, height: box.height * 400 },
      }),
    }));
    capture.still = { lines, barcodes: [], pages: 1, pagesRead: 1 };
    capture.photo = canvas.toDataURL("image/jpeg").split(",")[1]!;
    await userEvent.click(page.getByRole("button", { name: "Take Photo" }));
  };
  const answer = async (key: string, value: string) =>
    userEvent.click(
      await found(() =>
        document.querySelector<HTMLElement>(`[data-scan-ask="${key}"] [data-scan-answer="${value}"]`),
      ),
    );
  const entries = (device: Awaited<ReturnType<typeof open>>) =>
    device.query<{ title: string; details: string }>(
      "SELECT title, details FROM timeline_entry WHERE kind = 'nutrition' AND deleted_at IS NULL",
    );

  test("its panel, its front and two taps make one entry, and Undo takes it back", async () => {
    const device = await open();
    const clock = scanClock();
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    // Its last rows are never in view: a photo is asked for, and no whole panel takes it by itself.
    const unread = PLAIN.slice(
      0,
      PLAIN.findIndex(({ text }) => text.startsWith("Potassium")),
    );
    clock.eachRead((read) => void capture.turn(shown(unread), read));
    await expect.poll(scanCue).toBe("photo");
    await shoot(PLAIN);
    await expect.poll(scanCue).toBe("front");
    const front = {
      lines: [
        ...FRONT.slice(0, 3).map(({ text, box }) => ({ text, height: box!.height * 200 })),
        { text: "granola bars", height: 9 },
        { text: "NET WT 15.5 OZ", height: 4 },
      ],
    };
    clock.eachRead((read) => void capture.turn(front, read));
    await expect.poll(scanCue).toBe("enough");
    await userEvent.click(inScan("Done"));
    await expect.poll(lines).toEqual(["nutritionLabel"]);
    await check();
    // The front was read live: there is no photo of it to show.
    await found(() => document.querySelector('[data-scan-ask="name"]'));
    expect(document.querySelector('[data-scan-ask="name"] img')).toBeNull();
    await answer("name", "Granola bar");
    await found(() => document.querySelector('[data-scan-ask="had"] img'));
    await answer("had", "2");
    await userEvent.click(await found(() => document.querySelector<HTMLElement>("[data-scan-save]")));
    await expect.poll(async () => (await entries(device)).length).toBe(1);
    const made = (await entries(device)).map(({ title, details }) => ({
      title,
      ...(JSON.parse(details) as object),
    }));
    expect(made).toMatchObject([
      { title: "Granola bar", item: "food", energy: 460, servings: 2, nutrients: { protein: 7 } },
    ]);
    await userEvent.click(await found(() => inLine("Undo").query()));
    await expect.poll(async () => (await entries(device)).length).toBe(0);
  });

  test.each([
    [390, 844, "en"],
    [375, 667, "en"],
    [320, 667, "es"],
  ] as const)(
    "the opening list and its way to the how-to stand whole at %i by %i",
    async (width, height, language) => {
      await open({ width, height });
      await userEvent.click(scanButton());
      try {
        await applyLanguage(language);
        const how = await found(() => document.querySelector<HTMLElement>("[data-scan-how-open]"));
        const foot = await found(() => document.querySelector<HTMLElement>("[data-scan-ways]"));
        await expect
          .poll(() => foot.getBoundingClientRect().top - how.getBoundingClientRect().bottom)
          .toBeGreaterThanOrEqual(0);
      } finally {
        await applyLanguage("en");
      }
    },
  );

  test("with its switch off, its panel is read as before", async () => {
    setFlagOverride("nutritionScan", false);
    try {
      await open();
      await paste(PLAIN);
      await expect.poll(lines).toHaveLength(1);
      expect(lines()).not.toContain("nutritionLabel");
    } finally {
      clearFlagOverrides();
    }
  });
});

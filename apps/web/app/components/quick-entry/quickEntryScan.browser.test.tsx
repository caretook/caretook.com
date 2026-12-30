import type { DeviceOptions } from "../../../test/device";

import { SCAN_LABELS } from "@caretook/data/scan-labels";
import { MEDICATION_PAGES, OTHER_PAGES } from "@caretook/data/scan-pages";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { draftState } from "~/lib/assistant/quickEntryDraft";
import { closeQuickEntry, openQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { MEDICATION_SHEET_STATE } from "~/lib/medications/medicationSheets";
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
  test("asks of a text that names a medicine and shows too little of a label, and is sure of one that shows more", async () => {
    await open();
    await paste([{ text: "Aspirin 81 mg tablet" }, { text: "Take 1 tablet daily" }]);
    await expect.poll(lines).toEqual(["medicationLabel"]);
    await expect.poll(() => all()[0]?.dataset.quickMaybe).toBe("");
    await paste([
      { text: "Aspirin 81 mg tablet" },
      { text: "Take 1 tablet daily" },
      { text: "QTY: 30" },
      { text: "RX# 4420917" },
    ]);
    await expect.poll(lines).toEqual(["medicationLabel", "medicationLabel"]);
    await expect.poll(() => all()[0]?.dataset.quickMaybe).toBeUndefined();
  });

  test("a live scan that read a name and neither a strength nor directions only may be a label; a whole one is one", async () => {
    await open();
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    await expect
      .poll(() => (capture.show({ lines: [{ text: "ASPIRIN" }, { text: "QTY: 30" }] }), fieldsRead()))
      .toBeGreaterThan(0);
    await userEvent.click(inScan("Done"));
    await expect.poll(lines).toEqual(["medicationLabel"]);
    await expect.poll(() => all()[0]?.dataset.quickMaybe).toBe("");
    await cancelStep();
    await scanLabel();
    await expect.poll(lines).toEqual(["medicationLabel", "medicationLabel"]);
    await expect.poll(() => all()[0]?.dataset.quickMaybe).toBeUndefined();
  });

  // flow1 (2026-12-24): a message and a visit summary that named medicines were notes with no way to their list.
  test("a note that names two or more listed medicines offers them as a list in one tap, none ticked", async () => {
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
  });

  test("the medicines a note names are asked one after the other, all but the one the group has", async () => {
    await open();
    await paste(OTHER_PAGES.find((one) => one.id === "VisitNote")!.lines);
    await expect.poll(lines).toEqual(["note"]);
    await check();
    const offer = await found(() => document.querySelector<HTMLElement>("[data-quick-offer]"));
    await userEvent.click(page.elementLocator(offer));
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

  test("a photo that only may be a label is kept as its line at once, never shown as a label read for sure", async () => {
    await open();
    await scanPhoto([{ text: "Aspirin 81 mg tablet" }, { text: "Take 1 tablet daily" }]);
    await found(() => document.querySelector("[data-scan-kept]"));
    expect(document.querySelectorAll('[data-scan-field="read"]')).toHaveLength(0);
    await userEvent.click(inScan("Done"));
    await expect.poll(lines).toEqual(["medicationLabel"]);
    await expect.poll(() => all()[0]?.dataset.quickMaybe).toBe("");
  });

  test("a pasted list is a line and leaves the box as it was; Check saves it there, with Undo on the line", async () => {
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
    await userEvent.click(await found(() => inReview(/^Add 1 /).query()));
    await expect.poll(lines).toEqual(["added"]);
    expect(await aspirin()).toHaveLength(1);
    expect(all()[0]?.textContent?.replace(/\u00a0/g, " ")).toContain("Aspirin 81 mg added");
    // Said on the line: no toast, and Jot stays, the focus on the next scan.
    expect(document.querySelector("[data-toast]")).toBeNull();
    await expect.element(sheet()).toBeVisible();
    await expect.poll(() => document.activeElement).toBe(scanButton().element());

    // Undo takes it back, and the line waits as it was checked.
    await userEvent.click(inLine("Undo"));
    await expect.poll(lines).toEqual(["medicationList"]);
    expect(await aspirin()).toHaveLength(0);
  });

  test("one pasted line is typing", async () => {
    await open();
    const target = await found(() => box().query());
    const data = new DataTransfer();
    data.setData("text/plain", "Lisinopril 10 mg at 8am\n");
    const event = new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    // Left to the browser, which puts it in the box.
    expect(event.defaultPrevented).toBe(false);
    expect(lines()).toEqual([]);
  });

  test("a scanned label is a row in Jot, its check opened by the scanner's Done, and added from there", async () => {
    const device = await open();
    const lisinopril = () =>
      device.query("SELECT id FROM medication WHERE name = 'Lisinopril' AND deleted_at IS NULL", []);
    const before = (await lisinopril()).length;
    await scanLabel();
    await expect.poll(lines).toEqual(["medicationLabel"]);
    expect(says()).toEqual(["Lisinopril 10 mg", "Medicine label"]);
    await check();
    // The group has it: its update is offered first, and adding a second stays.
    await userEvent.click(await found(() => inReview("Add as a new one").query()));
    // Who prescribed it is asked first, and may stay open.
    await userEvent.click(await found(() => inReview("Add medication").query()));
    await expect.poll(lines).toEqual(["added"]);
    expect((await lisinopril()).length).toBe(before + 1);
    expect(heldScan()).toBeNull();
  });

  test("More details opens the form in Jot's place; closed, Jot is back with every line", async () => {
    const device = await open();
    await paste(TABLE.lines);
    await scanLabel();
    await expect.poll(lines).toEqual(["medicationLabel", "medicationList"]);
    await check();
    await userEvent.click(await found(() => document.querySelector("[data-scan-more]")));
    await expect.poll(() => device.location()).toBe(`${LIST}/new`);
    await expect.poll(() => field("name")?.value).toBe("Lisinopril");
    expect(FORM()?.querySelector('[data-scanned] [name="name"]')).not.toBeNull();
    expect(kept()).not.toMatch(/lisinopril/i);
    expect(lines()).toEqual([]);

    // Saved there: its line says so in Jot, over the page Jot was on.
    await userEvent.click(
      page.elementLocator(await found(FORM)).getByRole("button", { name: "Add medication", exact: true }),
    );
    await expect.poll(lines).toEqual(["added", "medicationList"]);
    await expect.poll(() => device.location()).toBe(LIST);
    expect(all()[0]?.textContent).toContain("1 medication added");
    // Its Undo is there whatever the save made beside the medication (B-3769).
    expect(inLine("Undo").query()).not.toBeNull();
  });

  test("a tap on a scanned box's ingredients opens the form at the first of them", async () => {
    const clock = scanClock();
    await open();
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    const front = {
      lines: ["Example Head", "Relief", "made up"].map((text, i) => ({ text, height: i < 2 ? 15 : 6 })),
    };
    const panel = {
      lines: [
        "Drug Facts",
        "Active ingredients (in each tablet)",
        "Aspirin 500 mg",
        "Caffeine 65 mg",
        "Uses",
      ].map((text) => ({ text })),
    };
    clock.eachRead((read) => void capture.turn(read < 10 ? front : panel, read));
    await expect.poll(scanCue).toBe("enough");
    await userEvent.click(inScan("Done"));
    await check();
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector<HTMLElement>("[data-scan-at]"))),
    );
    const names = () => [
      ...(FORM()?.querySelectorAll<HTMLInputElement>('[name="ingredientName"]:not([type="hidden"])') ?? []),
    ];
    await expect.poll(() => names().map((one) => one.value)).toEqual(["Aspirin", "Caffeine"]);
    await expect.poll(() => document.activeElement).toBe(names()[0]);
  });

  test("More details saved with nothing beside the medication has its Undo on its line", async () => {
    const device = await open();
    // The label without its pharmacy's rows: the save makes the medication and its entry alone.
    await scanLabel({ ...LABEL, lines: LABEL.lines.slice(2) }, 7);
    await check();
    await userEvent.click(await found(() => document.querySelector("[data-scan-more]")));
    await userEvent.click(
      page.elementLocator(await found(FORM)).getByRole("button", { name: "Add medication", exact: true }),
    );
    await expect.poll(lines).toEqual(["added"]);
    // As after the check's own Add: the medication goes, and the label waits again.
    const named = async () =>
      (await device.query("SELECT id FROM medication WHERE deleted_at IS NULL AND name = 'Lisinopril'"))
        .length;
    const saved = await named();
    await userEvent.click(inLine("Undo"));
    await expect.poll(lines).toEqual(["medicationLabel"]);
    expect(await named()).toBe(saved - 1);
  });

  // The save's own tags and conditions go back with it (B-3769): named to the server, never deleted here.
  test("More details saved with a tag has its Undo on its line, which takes the medication back", async () => {
    const device = await open();
    await scanLabel({ ...LABEL, lines: LABEL.lines.slice(2) }, 7);
    await check();
    await userEvent.click(await found(() => document.querySelector("[data-scan-more]")));
    const form = await found(FORM);
    // As the form's tag picker posts it, ahead of the form's own (empty) field.
    const held = Object.assign(document.createElement("input"), {
      type: "hidden",
      name: "heldTags",
      value: JSON.stringify([{ name: "Made-up tag" }]),
    });
    form.prepend(held);
    await userEvent.click(
      page.elementLocator(form).getByRole("button", { name: "Add medication", exact: true }),
    );
    await expect.poll(lines).toEqual(["added"]);
    const tagged = async () =>
      (
        await device.query(
          `SELECT m.id FROM medication m JOIN record_tag r ON r.medication_id = m.id
           WHERE m.deleted_at IS NULL AND m.name = 'Lisinopril'`,
        )
      ).length;
    expect(await tagged()).toBe(1);
    await userEvent.click(inLine("Undo"));
    await expect.poll(lines).toEqual(["medicationLabel"]);
    expect(await tagged()).toBe(0);
    // Nothing else was made, so nothing is said to stay.
    expect(document.querySelector("[data-toast]")).toBeNull();
  });

  test.each([
    ["takes the contact back too", false],
    ["says the contact stays once something else has used it", true],
  ])("More details saved with the label's pharmacy as a new contact: its Undo %s", async (_what, used) => {
    const device = await open();
    await scanLabel();
    await check();
    await userEvent.click(await found(() => document.querySelector("[data-scan-more]")));
    const names = async () =>
      (
        await device.query<{ name: string }>(
          "SELECT name FROM provider WHERE deleted_at IS NULL ORDER BY name",
        )
      ).map((row) => row.name);
    const before = await names();
    await userEvent.click(
      page.elementLocator(await found(FORM)).getByRole("button", { name: "Add medication", exact: true }),
    );
    await expect.poll(lines).toEqual(["added"]);
    const made = (await names()).filter((name) => !before.includes(name));
    expect(made.length).toBeGreaterThan(0);
    // Another medication filled at that pharmacy since.
    if (used)
      await device.db.powersync.execute(
        "INSERT INTO medication (id, group_id, name, pharmacy_id) SELECT 'filled-there', ?, 'Metformin', id FROM provider WHERE name = ?",
        [TEST_GROUP.id, made[0]],
      );
    await userEvent.click(inLine("Undo"));
    await expect.poll(lines).toEqual(["medicationLabel"]);
    if (!used) {
      await expect.poll(names).toEqual(before);
      expect(document.querySelector("[data-toast]")).toBeNull();
      return;
    }
    // The medication went; what is used since stays, and the toast names it.
    expect(await names()).toEqual([...before, ...made].sort());
    const said = await found(() => document.querySelector("[data-toast]"));
    expect(said.textContent).toContain(made[0]);
  });

  test("More details with the new medication form already open under Jot fills that form", async () => {
    onPhone();
    await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: `${LIST}/new`,
      frame: true,
      role: "caretaker",
      fixtures: [world()],
    });
    await found(FORM);
    openQuickEntry();
    await expect.element(sheet()).toBeVisible();
    await scanLabel();
    await expect.poll(lines).toEqual(["medicationLabel"]);
    await check();
    await userEvent.click(await found(() => document.querySelector("[data-scan-more]")));
    await expect.poll(() => field("name")?.value).toBe("Lisinopril");
    expect(heldScan()).toBeNull();
    // The form took the place of the one that was open, in history too: Cancel leaves it, to Jot (B-3729).
    await userEvent.click(
      page.elementLocator(await found(FORM)).getByRole("button", { name: "Cancel", exact: true }),
    );
    await expect.poll(FORM).toBeNull();
    await expect.poll(lines).toEqual(["medicationLabel"]);
  });

  // The open form may itself have come from Jot, with a typed medicine's draft in its history entry: none of that
  // medicine fills what the label lacks (Codex, on wave 5).
  test("More details over a form Jot opened with another medicine's draft takes nothing of that draft", async () => {
    onPhone();
    await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: `${LIST}/new`,
      state: {
        ...MEDICATION_SHEET_STATE,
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
  });

  test("the form left unsaved keeps the label's line", async () => {
    await open();
    await scanLabel();
    await expect.poll(lines).toEqual(["medicationLabel"]);
    await check();
    await userEvent.click(await found(() => document.querySelector("[data-scan-more]")));
    await expect.poll(() => field("name")?.value).toBe("Lisinopril");
    await userEvent.click(
      page.elementLocator(await found(FORM)).getByRole("button", { name: "Cancel", exact: true }),
    );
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

  test("words no reader knows are a note's line, one tap from saved, and Read as tries another way", async () => {
    const device = await open();
    const notes = () =>
      device.query("SELECT id FROM timeline_entry WHERE kind = 'note' AND deleted_at IS NULL", []);
    const before = (await notes()).length;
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

  test("a removed line comes back on Undo, and stays gone once Jot closes", async () => {
    await open();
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
    await userEvent.click(inLine("Remove Contacts"));
    await expect.poll(lines).toEqual(["removed"]);
    closeQuickEntry();
    await waitUntil(() => !document.querySelector("[data-quick-entry]"), "Jot closed");
    openQuickEntry();
    await expect.element(sheet()).toBeVisible();
    expect(lines()).toEqual([]);
  });

  test("a tap outside doesn't close full Jot; Done does, and what waits is there again", async () => {
    const device = await open();
    await paste(TEAM);
    await expect.poll(lines).toEqual(["contacts"]);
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
  });

  test("a typed line saved while something waits leaves Jot open", async () => {
    const device = await open();
    const notes = () =>
      device.query("SELECT id FROM timeline_entry WHERE kind = 'note' AND deleted_at IS NULL", []);
    const before = (await notes()).length;
    await paste(TEAM);
    await expect.poll(lines).toEqual(["contacts"]);
    await userEvent.fill(box(), "walked to the park");
    await userEvent.click(sheet().getByRole("button", { name: "Save", exact: true }));
    await expect.poll(async () => (await notes()).length).toBe(before + 1);
    expect(device.location()).toBe(LIST);
    expect(lines()).toEqual(["contacts"]);
    expect((box().element() as HTMLTextAreaElement).value).toBe("");
  });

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
  const OTHER = SCAN_LABELS.find((one) => one.id === "B")!;

  test("Done, scan another keeps the bottle as a line and starts clean: the next one has nothing of it", async () => {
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
    await expect.poll(() => (capture.show(OTHER), fieldsRead())).toBeGreaterThan(5);
    expect(fieldSays("Name")).toContain("Metformin");
    expect(fieldSays("Rx number")).not.toContain("6104427");
    await userEvent.click(inScan("Done"));
    await expect.poll(lines).toEqual(["medicationLabel", "medicationLabel"]);
    expect(document.querySelector("[data-scan-screen]")).toBeNull();
    expect(says(0)[0]).toContain("Metformin");
    expect(says(1)[0]).toContain("Lisinopril");
  });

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
  const keepFirst = async () => {
    await open();
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    await turnLabel(8, LABEL);
    await userEvent.click(inScan("Done, scan another"));
    await expect.poll(lines).toEqual(["medicationLabel"]);
  };

  test.each([
    [
      "another medicine from the same pharmacy, for the same person, taken the same way",
      "METFORMIN 500 MG TABLET",
      "Metformin",
    ],
    ["the same medicine at another strength", "LISINOPRIL 20 MG TABLET", "Lisinopril"],
  ])("the next bottle reads though most of its words were on the last: %s", async (_, drug, name) => {
    await keepFirst();
    const next = sibling(drug, "6104555");
    await turnLabel(8, next);
    expect(fieldSays("Name")).toContain(name);
    expect(fieldSays("Strength")).toContain(drug.includes("20") ? "20 mg" : "500 mg");
    expect(fieldSays("Rx number")).toContain("6104555");
    await userEvent.click(inScan("Done"));
    await expect.poll(lines).toEqual(["medicationLabel", "medicationLabel"]);
  });

  // The iPhone starts a scan that reads on as a new one, and says at once that nothing is in view yet.
  test("Keep scanning at the stop is another turn, over in its own time", async () => {
    await open();
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    await turnLabel(8, LABEL);
    await found(() => document.querySelector("[data-scan-resting]"));
    await userEvent.click(inScan("Keep scanning"));
    await expect.poll(() => capture.held).toBe(false);
    await expect.poll(scanCue).not.toBe("enough");
    await turnLabel(8, LABEL);
    expect(fieldSays("Name")).toContain("Lisinopril");
  });

  // The user, on the phone, 2026-12-27: "keep scanning shouldn't clear what was read. Start over should".
  test("Keep scanning takes nothing away, and Done right after hands over what was read", async () => {
    await open();
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    await turnLabel(8, LABEL);
    await found(() => document.querySelector("[data-scan-resting]"));
    const read = fieldsRead();
    await userEvent.click(inScan("Keep scanning"));
    await expect.poll(() => capture.held).toBe(false);
    // As the iPhone says it: nothing in view yet. Then a side with none of it.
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
    // Words a list's reader claims: as the first thing in view they are a list (below).
    const kinds = new Set<string | null | undefined>();
    for (let look = 0; look < 40; look++) {
      capture.turn(TABLE, look);
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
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

    test("its x takes it out before it is read, with Undo", async () => {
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
    });

    // One with no words is taken for a device's (`quickEntryDisplay.browser.test.tsx`).
    test("the phone couldn't read says so in its row, is no note to add, and the camera runs on", async () => {
      await start([]);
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

  test("a kept line opens its check from the scanner, and closing it is the scanner again", async () => {
    await keepFirst();
    await userEvent.click(page.elementLocator(await found(() => document.querySelector("[data-scan-kept]"))));
    await found(review);
    expect(document.querySelector("[data-scan-screen]")).toBeNull();
    await userEvent.click(inReview("Cancel"));
    await found(() => document.querySelector("[data-scan-screen]"));
    expect(document.querySelectorAll("[data-scan-kept]").length).toBe(1);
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

  test("opens on the small outline with one quiet line, no kind and no field; a bottle names itself and shows the fields", async () => {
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
    await expect.poll(() => (capture.show(LABEL), named())).toBe("label");
    expect(fields()).toBeGreaterThan(5);
    expect(quiet()).toBeNull();
    // The outline does not move for a label.
    expect(outline()).toBe("small");
    // It never goes dark again by itself: the bottle turned away leaves the fields.
    capture.show();
    for (let frame = 0; frame < 3; frame++) await new Promise(requestAnimationFrame);
    expect(named()).toBe("label");
  });

  test("a page seen names itself and the outline glides out; Change, then Label, is the way back, and it stays", async () => {
    await start();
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

  // m405 (a): the stopped camera said "Start over" and showed no such button where one scan follows another.
  test("a camera that stopped has its Start over: before anything is seen, and with a bottle in hand", async () => {
    await start();
    capture.end("failed");
    await expect.element(page.getByText(/^The camera stopped/)).toBeVisible();
    await userEvent.click(inScan("Start over"));
    await expect.poll(() => capture.starts).toBe(2);
    await expect.poll(() => capture.running).toBe(true);
    await expect.poll(() => (capture.show(LABEL), named())).toBe("label");
    capture.end("failed");
    await expect.element(page.getByText(/^The camera stopped/)).toBeVisible();
    await userEvent.click(inScan("Start over"));
    await expect.poll(() => capture.starts).toBe(3);
  });

  test("List or report by hand reads nothing; Label by hand reads what is in view; Start over forgets the choice", async () => {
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
  });
});

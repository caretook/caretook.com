import type { DeviceOptions } from "../../../test/device";

import { SCAN_LABELS } from "@caretook/data/scan-labels";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearFlagOverrides, setFlagOverride } from "~/lib/app-shell/flags";
import { clearRecentActions } from "~/lib/app-shell/recentActions";
import { closeQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { clearUndo } from "~/lib/medications/passUndo";
import { dropWaitingScans } from "~/lib/scan/waitingScans";
import { FORM, LIST, MEDICATION_ROUTES, world } from "~/routes/app/groups/medications/medicationWorld";
import { postedDay, typeDay } from "../../../test/dayField";
import { renderWithDevice } from "../../../test/device";
import { found, waitUntil } from "../../../test/found";
import { scanClock } from "../../../test/scanClock";
import { capture, onPhone } from "../../../test/standInCapture";
import { fieldsRead, scanCue } from "../../../test/turnLabel";

vi.mock("@capacitor/core", () => import("../../../test/standInCapture"));
vi.mock("@capacitor/app", () => ({
  App: { addListener: () => Promise.resolve({ remove: () => Promise.resolve() }) },
}));
vi.mock("capacitor-secure-storage-plugin", () => ({
  SecureStoragePlugin: {
    get: () => Promise.reject(new Error("Item with given key does not exist")),
    keys: () => Promise.resolve({ value: [] }),
  },
}));
// The phone's SQLite: the browser's, which has the same class.
vi.mock("@powersync/capacitor", async () => ({
  PowerSyncDatabase: (await import("@powersync/web")).PowerSyncDatabase,
}));

// One sitting, end to end, on a phone: scans one after another, the lines that wait, "Check all", Done and Undo,
// from Jot and from a door. Each step's own rules are its own file's tests (quickEntryScan, quickEntryLabs,
// medicationScan); this one says they hold together. Every label and report is made up.

const LISINOPRIL = SCAN_LABELS.find((one) => one.id === "A")!;
const METFORMIN = SCAN_LABELS.find((one) => one.id === "B")!;
/** A lab report with no date on it. */
const UNDATED = [
  "Test\tResult\tUnits\tReference Range",
  "Sodium\t139\tmmol/L\t135 - 145",
  "Potassium\t4.1\tmmol/L\t3.5 - 5.1",
].map((text) => ({ text }));

const open = (options: Partial<DeviceOptions> = {}) => {
  onPhone();
  return renderWithDevice({
    route: MEDICATION_ROUTES,
    url: LIST,
    frame: true,
    role: "caretaker",
    fixtures: [world()],
    ...options,
  });
};
const sheet = () => page.getByRole("dialog", { name: "Jot" });
const jotButton = () => page.getByRole("button", { name: "Jot", exact: true });
/** Jot's button once it is closed over one line that waits. */
const waitingJot = () => page.getByRole("button", { name: "Jot, 1 waiting", exact: true });
const all = () => [...document.querySelectorAll<HTMLElement>("[data-quick-line]")];
/** What every line is, the newest first. */
const lines = () => all().map((one) => one.dataset.quickLine);
const inLine = (name: string, at = 0) =>
  page.elementLocator(all()[at]!).getByRole("button", { name, exact: true });
/** A line's step is up: its check, or a note's. */
const step = () => document.querySelector<HTMLElement>("[data-scan-review], [data-quick-note]");
/**
 * Opens a line's check by its row, the one way to it. The scanner's Done opens it by itself (one walk through
 * what waits): then there is nothing to tap.
 */
const check = async (at = 0) => {
  const what = await found(
    () => step() ?? all()[at]?.querySelector<HTMLButtonElement>("[data-scan-item-open]:enabled"),
  );
  if (what.matches("[data-scan-item-open]")) await userEvent.click(page.elementLocator(what));
  await found(step);
};
/** Everything that waits, walked: by "Check all", or already up after the scanner's Done. */
const checkAll = async () => {
  const what = await found(() => step() ?? document.querySelector<HTMLElement>("[data-quick-check-all]"));
  if (what.matches("[data-quick-check-all]")) await userEvent.click(page.elementLocator(what));
  await found(step);
};
/** Leaves the step that is up by its Cancel: back in Jot's list. */
const cancelStep = async () => {
  await userEvent.click(page.elementLocator(await found(step)).getByRole("button", { name: "Cancel" }));
  await expect.poll(step).toBeNull();
};
const inStep = async (name: string | RegExp) =>
  page.elementLocator(await found(step)).getByRole("button", { name, exact: typeof name === "string" });
const review = () => document.querySelector<HTMLElement>("[data-scan-review]");
const inReview = async (name: string | RegExp) =>
  page.elementLocator(await found(review)).getByRole("button", { name, exact: typeof name === "string" });
/** Adds the label in the check as a medication of its own, also where the group has one it could update. */
/** The bottle in the check is added; as a second of one the group has, who prescribed it is asked first. */
const addBottle = async () => {
  await userEvent.click(await inReview(/^(Add medication|Add as a new one)$/));
  if (review()?.querySelector("[data-scan-ask]")) await userEvent.click(await inReview("Add medication"));
};
const ticks = () =>
  [...(review()?.querySelectorAll<HTMLElement>("[data-scan-row]") ?? [])].map((row) => row.dataset.scanRow);
/** A button of the scan's own screen: full Jot has a Done of its own under it. */
const inScan = (name: string) =>
  page
    .elementLocator(document.querySelector("[data-scan-screen]")!)
    .getByRole("button", { name, exact: true });
/** Turns a bottle before the camera until its name and strength are sure: a guess would be asked in its check. */
const show = async (label: (typeof SCAN_LABELS)[number]) => {
  let at = 0;
  await expect.poll(() => (capture.turn(label, at++), ["enough", "ready"].includes(scanCue()))).toBe(true);
  expect(fieldsRead()).toBeGreaterThan(5);
};
/** A photo of these lines, taken on the scan's screen. */
const takePhoto = async (rows: readonly { text: string }[]) => {
  capture.still = { lines: [...rows], barcodes: [], pages: 1, pagesRead: 1 };
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 40;
  canvas.getContext("2d")!.fillRect(0, 0, 40, 40);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  const files = new DataTransfer();
  files.items.add(new File([blob!], "photo.png", { type: "image/png" }));
  const input = await found(() => document.querySelector<HTMLInputElement>("[data-scan-photo]"));
  input.files = files.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
};
/** The scanner lists this many things read: a photo is read behind the camera, which runs on. */
const scanned = (count: number) =>
  expect.poll(() => document.querySelectorAll("[data-scan-kept]").length).toBe(count);
/** Jot's own Done, which closes it. */
const closeJot = async () => {
  await userEvent.click(await found(() => document.querySelector<HTMLElement>("[data-quick-done]")));
  await waitUntil(() => !sheet().query(), "Jot to close");
};

beforeEach(() => {
  scanClock();
  capture.reset();
  setFlagOverride("labScan", true);
});
afterEach(() => {
  clearFlagOverrides();
  clearRecentActions();
  clearUndo();
  closeQuickEntry();
  dropWaitingScans();
});

/** A PDF picked on the scan's screen, which the phone's reader reads as these lines. */
const pickPdf = async (rows: readonly { text: string }[]) => {
  capture.still = { lines: [...rows], barcodes: [], pages: 1, pagesRead: 1 };
  const files = new DataTransfer();
  files.items.add(new File(["%PDF-1.4 made up"], "report.pdf", { type: "application/pdf" }));
  const input = await found(() => document.querySelector<HTMLInputElement>("[data-scan-file]"));
  input.files = files.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
};
const keepPdf = () => document.querySelector<HTMLInputElement>("[data-keep-document]");

// On a phone Jot's box has no file button of its own: a PDF is picked on the scan's screen (B-3723).
describe("a PDF picked on the scan's screen", () => {
  test("offers to keep the PDF in its check, unticked, as one picked on the website does; a photo offers none", async () => {
    // As it is where files are no documents: with those on, a short report is Paperwork.
    setFlagOverride("paperwork", false);
    await open();
    await userEvent.click(jotButton());
    await userEvent.click(page.getByRole("button", { name: "Scan a label, a list or a report" }));
    await expect.poll(() => capture.running).toBe(true);
    await pickPdf(UNDATED);
    await scanned(1);
    await userEvent.click(inScan("Done"));
    await expect.poll(lines).toEqual(["labResults"]);
    expect(capture.read).toContain("pdf");
    // The offer is in its check, which the scanner's Done opened.
    expect((await found(keepPdf)).checked).toBe(false);
    await cancelStep();

    await userEvent.click(page.getByRole("button", { name: "Scan a label, a list or a report" }));
    await expect.poll(() => capture.running).toBe(true);
    await takePhoto(UNDATED);
    await scanned(2);
    await userEvent.click(inScan("Done"));
    await expect.poll(() => lines().length).toBe(2);
    // The photo's check, the newest, offers none; the PDF's, next in the walk, does.
    await expect.poll(() => review()?.textContent).toContain("1 of 2");
    expect(keepPdf()).toBeNull();
    await userEvent.click(await inStep("Skip"));
    await expect.poll(() => review()?.textContent).toContain("2 of 2");
    expect(await found(keepPdf)).not.toBeNull();
  });
});

describe("one sitting, from the scan to its Undo", () => {
  test("from Jot: a bottle, then a lab report with no date; Check all asks its day, takes a changed one, and each Undo puts its line back", async () => {
    const device = await open();
    const medicines = () =>
      device.query("SELECT id FROM medication WHERE name = 'Lisinopril' AND deleted_at IS NULL", []);
    const labs = () =>
      device.query<{ occurred_at: string }>(
        "SELECT occurred_at FROM timeline_entry WHERE kind = 'labResults' AND deleted_at IS NULL",
        [],
      );
    const on = async (day: string) => (await labs()).filter((one) => one.occurred_at.startsWith(day)).length;
    const before = { medicines: (await medicines()).length, labs: (await labs()).length };

    await userEvent.click(jotButton());
    await userEvent.click(page.getByRole("button", { name: "Scan a label, a list or a report" }));
    await expect.poll(() => capture.running).toBe(true);
    await show(LISINOPRIL);
    await userEvent.click(inScan("Done, scan another"));
    await expect.poll(lines).toEqual(["medicationLabel"]);
    // The report's photo is kept at once, and Done is the way back to Jot.
    await takePhoto(UNDATED);
    await scanned(2);
    await userEvent.click(inScan("Done"));
    await expect.poll(lines).toEqual(["labResults", "medicationLabel"]);
    // Nothing is written by scanning.
    expect((await medicines()).length).toBe(before.medicines);
    expect((await labs()).length).toBe(before.labs);

    // The walk, newest first: the report has no day, so its button goes to the day and nothing is saved.
    await checkAll();
    await expect.poll(() => review()?.textContent).toContain("1 of 2");
    await expect.poll(ticks).toEqual(["ticked", "ticked"]);
    expect(postedDay("scan-day") ?? "").toBe("");
    const lead = await found(() => review()?.querySelector<HTMLElement>("[data-scan-save]"));
    expect(lead.textContent).toBe("1 to check");
    await userEvent.click(page.elementLocator(lead));
    await expect.poll(() => !!document.activeElement?.closest("[data-scan-day]")).toBe(true);
    expect((await labs()).length).toBe(before.labs);
    await typeDay("scan-day", "2026-03-04");
    await expect.poll(ticks).toEqual(["ticked", "ticked"]);
    // The day changed again before Add: the last one picked is the one saved.
    await typeDay("scan-day", "2026-03-05");
    await expect.poll(() => postedDay("scan-day")).toBe("2026-03-05");
    expect(ticks()).toEqual(["ticked", "ticked"]);
    await userEvent.click(await inReview("Add 2 results"));
    await expect.poll(() => review()?.textContent).toContain("2 of 2");
    await addBottle();
    await expect.poll(lines).toEqual(["added", "added"]);
    await waitUntil(() => !review(), "the walk over");
    expect(await on("2026-03-05")).toBe(1);
    expect(await on("2026-03-04")).toBe(0);
    expect((await labs()).length).toBe(before.labs + 1);
    expect((await medicines()).length).toBe(before.medicines + 1);

    // Each line has its own Undo: the report waits again, the bottle stays added.
    await userEvent.click(inLine("Undo", 0));
    await expect.poll(lines).toEqual(["labResults", "added"]);
    expect((await labs()).length).toBe(before.labs);
    expect((await medicines()).length).toBe(before.medicines + 1);
    // Checked again, it is as it was added: its rows ticked, on the day that was picked (B-3685).
    await check();
    await expect.poll(() => postedDay("scan-day")).toBe("2026-03-05");
    expect(ticks()).toEqual(["ticked", "ticked"]);
    await userEvent.click(await inReview("Add 2 results"));
    await expect.poll(lines).toEqual(["added", "added"]);
    expect(await on("2026-03-05")).toBe(1);
    await userEvent.click(inLine("Undo", 1));
    await expect.poll(lines).toEqual(["added", "medicationLabel"]);
    expect((await medicines()).length).toBe(before.medicines);

    // Done closes Jot: what was added is gone from it, what waits is there the next time.
    await closeJot();
    await userEvent.click(waitingJot());
    await expect.poll(lines).toEqual(["medicationLabel"]);
  });

  test("from the new medication form: two bottles wait in Jot over it; Check all adds both, an Undo keeps the form, which shows the way back to what waits", async () => {
    const device = await open({ url: `${LIST}/new` });
    const named = async (name: string) =>
      (await device.query("SELECT id FROM medication WHERE name LIKE ? AND deleted_at IS NULL", [`${name}%`]))
        .length;
    const before = { lisinopril: await named("Lisinopril"), metformin: await named("Metformin") };

    await userEvent.click(page.getByRole("button", { name: "Scan", exact: true }));
    await expect.poll(() => capture.running).toBe(true);
    await show(LISINOPRIL);
    await userEvent.click(inScan("Done, scan another"));
    await expect.poll(() => document.querySelectorAll("[data-scan-kept]").length).toBe(1);
    await show(METFORMIN);
    await userEvent.click(inScan("Done"));
    // Both are Jot's lines, over the form, which has no check of its own up.
    await expect.element(sheet()).toBeVisible();
    await expect.poll(lines).toEqual(["medicationLabel", "medicationLabel"]);
    expect(document.querySelector("[data-scan-more]")).toBeNull();
    expect(FORM()).not.toBeNull();

    await checkAll();
    await expect.poll(() => review()?.textContent).toContain("1 of 2");
    await addBottle();
    await expect.poll(() => review()?.textContent).toContain("2 of 2");
    await addBottle();
    await expect.poll(lines).toEqual(["added", "added"]);
    expect(await named("Lisinopril")).toBe(before.lisinopril + 1);
    expect(await named("Metformin")).toBe(before.metformin + 1);

    // The newest taken back waits again, so the form it came from stays when Jot closes.
    await userEvent.click(inLine("Undo", 0));
    await expect.poll(lines).toEqual(["medicationLabel", "added"]);
    expect(await named("Metformin")).toBe(before.metformin);
    await closeJot();
    await waitUntil(() => !!FORM() && !FORM()!.closest("[inert]"), "the form in reach again");
    expect(device.location()).toBe(`${LIST}/new`);

    // The form is a sheet over the frame's own Jot button, so the way to what waits is by the form's Scan
    // button, wearing the same count (B-3686).
    const door = await found(() => document.querySelector<HTMLElement>("[data-jot-door]"));
    expect(door.getAttribute("aria-label")).toBe("Jot, 1 waiting");
    await userEvent.click(door);
    await expect.poll(lines).toEqual(["medicationLabel"]);
    await check();
    await addBottle();
    await expect.poll(lines).toEqual(["added"]);
    expect(await named("Metformin")).toBe(before.metformin + 1);
    // Nothing waits and nothing was typed: the form closes with Jot, and no count is left anywhere.
    await closeJot();
    await expect.poll(() => device.location()).toBe(LIST);
    expect(document.querySelector("[data-jot-waiting]")).toBeNull();
  });
});

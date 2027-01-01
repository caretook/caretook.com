import type { DisplayKind } from "@caretook/data/domain";
import type * as devicePhoto from "~/lib/scan/devicePhoto";
import type { DisplayRead } from "~/lib/scan/displayRead";

import { MEDICATION_PAGES } from "@caretook/data/scan-pages";
import { beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { dropDisplaysAside } from "~/lib/scan/displayQueue";
import { dropWaitingScans } from "~/lib/scan/waitingScans";
import { LIST, MEDICATION_ROUTES, world } from "~/routes/app/groups/medications/medicationWorld";
import { renderWithDevice } from "../../../test/device";
import { encoded } from "../../../test/encoded";
import { found } from "../../../test/found";
import { getByCss } from "../../../test/locators";
import { scanClock } from "../../../test/scanClock";
import { capture, onPhone, textOf } from "../../../test/standInCapture";
import { fieldsRead, scanCue } from "../../../test/turnLabel";
import { changePage, withPageChange } from "./pageChange.fixture";

vi.mock("@capacitor/core", () => import("../../../test/standInCapture"));
vi.mock("@capacitor/app", () => ({
  App: { addListener: () => Promise.resolve({ remove: () => Promise.resolve() }) },
}));
vi.mock("capacitor-secure-storage-plugin", () => import("../../../test/emptyKeychain"));
// The phone's SQLite: the browser's, which has the same class.
vi.mock("@powersync/capacitor", async () => ({
  PowerSyncDatabase: (await import("@powersync/web")).PowerSyncDatabase,
}));

// Jot's scanner where the phone reads devices' screens: a photo nothing places is a device's, it waits in the
// strip while the scanner runs on, Done opens the shared check over it, and one Save makes the reading. The
// reader is a stand-in whose answers the test gives. Every number is made up.

const phone = vi.hoisted(() => ({
  kinds: [] as readonly DisplayKind[],
  reads: [] as ((said: DisplayRead) => void)[],
  seen: [] as unknown[],
  /** Why this phone reads no device, where it says. */
  missing: null as "unsupported" | "notReady" | null,
  /** The rule whether a photo is a device's fails. */
  faulty: false,
}));
vi.mock("~/lib/scan/devicePhoto", async (original) => {
  const real = await original<typeof devicePhoto>();
  return {
    ...real,
    ofDevice: (...of: Parameters<typeof real.ofDevice>) => {
      if (phone.faulty) throw new Error("A made-up fault");
      return real.ofDevice(...of);
    },
  };
});
vi.mock("~/lib/scan/displayRead", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  useDisplayReads: () => phone.kinds,
  useDisplayMissing: () => phone.missing,
  readDisplay: (_picture: Blob, options?: { seen?: unknown }) => {
    phone.seen.push(options?.seen);
    return new Promise<DisplayRead>((answer) => phone.reads.push(answer));
  },
}));

const BOTH: readonly DisplayKind[] = ["cuff", "oximeter"];
const cuff = (values: Record<string, number>): DisplayRead => ({
  kind: "cuff",
  answers: ["a", "a"],
  named: { values, look: [] },
});

const open = async (kinds: readonly DisplayKind[]) => {
  phone.kinds = kinds;
  onPhone();
  const device = await renderWithDevice({
    route: withPageChange(MEDICATION_ROUTES),
    url: LIST,
    frame: true,
    role: "caretaker",
    fixtures: [world()],
  });
  await userEvent.click(page.getByRole("button", { name: "Jot", exact: true }));
  await userEvent.click(page.getByRole("button", { name: "Scan a label, a list or a report" }));
  await found(() => document.querySelector("[data-scan-screen]"));
  return device;
};
/** A photo picked on the scanner, in which the phone's reader finds these lines. */
const photoOf = async (...lines: string[]) => {
  capture.still = { ...textOf({ lines: lines.map((text) => ({ text })) }), pages: 1, pagesRead: 1 };
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 40;
  canvas.getContext("2d")!.fillRect(0, 0, 40, 40);
  const files = new DataTransfer();
  files.items.add(new File([encoded(canvas)], "photo.png", { type: "image/png" }));
  const input = await found(() => document.querySelector<HTMLInputElement>("[data-scan-photo]"));
  input.files = files.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
};
/** A photo with no words in it, which goes on to the device's reader once its words were looked for. */
const wordless = async () => {
  const before = phone.reads.length;
  await photoOf();
  await expect.poll(() => phone.reads.length).toBe(before + 1);
};
/** What a cuff prints round its screen, and things lying behind it. Made up. */
const CUFF = ["SYSTOLIC mmHg", "DIASTOLIC mmHg", "PULSE /min", "START STOP", "MEMORY"];
const BEHIND = [
  "Kitchen calendar",
  "Tuesday market",
  "Remote control",
  "Volume channel menu",
  "Garden seeds",
];
const inScan = (name: string) =>
  page
    .elementLocator(document.querySelector("[data-scan-screen]")!)
    .getByRole("button", { name, exact: true });
const SCANNER = "[data-scan-screen]";
const JOT = "[data-quick-lines]";
/** What Jot's list holds, the newest first. */
const lines = () =>
  [...document.querySelectorAll<HTMLElement>("[data-quick-line]")].map((one) => one.dataset.quickLine);
const review = () => document.querySelector("[data-scan-review]");
const inJot = (name: string | RegExp) =>
  page.elementLocator(document.querySelector<HTMLElement>(JOT)!).getByRole("button", { name });
const taken = (within: string) => document.querySelectorAll(`${within} [data-display-photo]`).length;
const vitals = (device: Awaited<ReturnType<typeof open>>) =>
  device.query<{ readings: string }>(
    "SELECT json_extract(details, '$.readings') AS readings FROM timeline_entry WHERE kind = 'vital' AND deleted_at IS NULL",
  );

let clock: ReturnType<typeof scanClock>;
beforeEach(() => {
  capture.reset();
  clock = scanClock();
  dropWaitingScans();
  dropDisplaysAside();
  phone.reads = [];
  phone.seen = [];
  phone.missing = null;
  phone.faulty = false;
});

test("a device's photo on Jot's scanner is a row there and, the scanner closed, in Jot's list; its tap opens the check and one Save saves it", async () => {
  const device = await open(BOTH);
  await wordless();
  await expect.poll(() => taken(SCANNER)).toBe(1);
  phone.reads[0]!(cuff({ systolic: 121, diastolic: 79, heartRate: 66 }));

  // Done opens its check in the scanner's place, its camera stopped.
  await userEvent.click(inScan("Done"));
  await expect.poll(() => document.querySelectorAll("[data-scan-card]").length).toBe(1);
  expect(document.querySelector(SCANNER)).toBeNull();
  await expect.element(page.getByRole("button", { name: /^Save/ })).toBeVisible();
  // Cancel leaves it a row of Jot's list, saying what was read; nothing is saved before its Save.
  await page.getByRole("button", { name: "Cancel" }).last().click();
  await expect.poll(review).toBeNull();
  await expect.poll(() => taken(JOT)).toBe(1);
  expect(lines()).toEqual(["device"]);
  await expect.element(inJot("Blood pressure 121/79 · pulse 66")).toBeVisible();
  expect(await vitals(device)).toEqual([]);

  await userEvent.click(inJot(/^Blood pressure/));
  await page.getByRole("button", { name: /^Save/ }).click();
  await expect.poll(async () => (await vitals(device)).length).toBe(1);
  expect((await vitals(device))[0]?.readings).toContain("121");
  await expect.poll(() => document.querySelector("[data-display-photo]")).toBeNull();
});

test("a cuff's photo, its printed words and the things behind it in view, is a device's and never a medicine label (B-4037, B-4038); its row's x takes it out, with Undo, and out it is never checked; left in, it waits while Jot is closed", async () => {
  const device = await open(BOTH);
  await photoOf(...CUFF, ...BEHIND);
  await expect.poll(() => phone.reads.length).toBe(1);
  expect(taken(SCANNER)).toBe(1);
  // Nothing was kept of it as words, the camera runs on, and its picture is not held.
  expect(document.querySelector("[data-scan-screen]")?.textContent).not.toMatch(/medicine label|Bystolic/);
  await expect.poll(() => capture.running && !capture.held).toBe(true);
  // Kept, and the cuff still in view is not asked for again.
  await expect.element(inScan("Done, scan another")).toBeEnabled();
  phone.reads[0]!(cuff({ systolic: 121, diastolic: 79, heartRate: 66 }));
  // The x in the scanner's own list is the same one: out, with its Undo there.
  await userEvent.click(inScan("Remove Blood pressure"));
  await expect.poll(() => taken(SCANNER)).toBe(0);
  await userEvent.click(inScan("Undo"));
  await expect.poll(() => taken(SCANNER)).toBe(1);
  await userEvent.click(inScan("Done"));
  await page.getByRole("button", { name: "Cancel" }).last().click();
  await expect.poll(review).toBeNull();
  await expect.poll(() => taken(JOT)).toBe(1);

  // Jot closed and opened again, it waits as the list's other rows do.
  await userEvent.click(page.elementLocator(await found(() => document.querySelector("[data-quick-done]"))));
  await expect.poll(() => document.querySelector("[data-quick-entry]")).toBeNull();
  // Jot's button wears its count, as for any row that waits.
  await userEvent.click(page.getByRole("button", { name: "Jot, 1 waiting", exact: true }));
  await expect.poll(() => taken(JOT)).toBe(1);

  await userEvent.click(inJot("Remove Blood pressure"));
  await expect.poll(() => taken(JOT)).toBe(0);
  await expect.element(page.getByText("Blood pressure removed")).toBeVisible();
  await userEvent.click(inJot("Undo"));
  await expect.poll(() => taken(JOT)).toBe(1);
  await userEvent.click(inJot("Remove Blood pressure"));
  await expect.poll(() => taken(JOT)).toBe(0);
  // Nothing waits to be checked: no row opens a check, and nothing was saved.
  expect(inJot(/^Blood pressure/).elements()).toHaveLength(0);
  expect(await vitals(device)).toEqual([]);
});

/**
 * A box's front, then its panel with an amount misread, till the scan asks for a photo: what is read stays in hand.
 * `panelOnly`: its front is never in view.
 */
const boxAsksPhoto = async ({ panelOnly = false } = {}) => {
  await expect.poll(() => capture.running).toBe(true);
  const front = {
    lines: ["Example", "Daily", "made up"].map((text, i) => ({ text, height: i < 2 ? 15 : 6 })),
  };
  const sure = ["Zinc 11 mg", "Iron 18 mg", "Biotin 30 mcg", "Iodine 150 mcg", "Selenium 55 mcg"];
  const panel = { lines: ["Supplement Facts", ...sure, "Manganese ,3 mg"].map((text) => ({ text })) };
  clock.eachRead((read) => void capture.turn(read < 10 && !panelOnly ? front : panel, read));
  await expect.poll(scanCue).toBe(panelOnly ? "frontFirst" : "photo");
};

test("a cuff photographed with a scanned box still in hand is a device's row, and the box stays read: Done keeps both", async () => {
  await open(BOTH);
  await boxAsksPhoto();
  const read = fieldsRead();
  expect(read).toBeGreaterThan(0);
  await photoOf(...CUFF);
  await expect.poll(() => phone.reads.length).toBe(1);
  expect(phone.seen).toEqual(["cuff"]);
  // No camera reads the box anew: what shows is what was read before the photo, for Done.
  expect(capture.running).toBe(false);
  expect(document.querySelector("[data-scan-screen] [role=alert]")?.textContent).toBeFalsy();
  await expect.poll(fieldsRead).toBe(read);
  phone.reads[0]!(cuff({ systolic: 121, diastolic: 79, heartRate: 66 }));
  await userEvent.click(inScan("Done"));
  await expect.poll(() => document.querySelector(SCANNER)).toBeNull();
  await expect.poll(() => lines().sort()).toEqual(["device", "medicationLabel"]);
});

test("a box read by its facts panel alone stays read when a cuff is photographed: its count shows, and Done keeps both", async () => {
  await open(BOTH);
  await boxAsksPhoto({ panelOnly: true });
  const read = fieldsRead();
  expect(read).toBeGreaterThan(0);
  await photoOf(...CUFF);
  await expect.poll(() => phone.reads.length).toBe(1);
  expect(capture.running).toBe(false);
  // What was read stands. Its name, hidden while the front was asked for, may show again: nothing else may.
  const besideName = () =>
    [...document.querySelectorAll('[data-scan-field]:not([data-scan-field="waiting"])')].filter(
      (row) => !row.textContent.includes("Name"),
    ).length;
  await expect.poll(besideName).toBe(read);
  phone.reads[0]!(cuff({ systolic: 121, diastolic: 79, heartRate: 66 }));
  await userEvent.click(inScan("Done"));
  await expect.poll(() => document.querySelector(SCANNER)).toBeNull();
  await expect.poll(() => lines().sort()).toEqual(["device", "medicationLabel"]);
});

test("with the label named by hand and nothing read of it, a cuff's photo leaves the camera running, and no empty label", async () => {
  await open(BOTH);
  await expect.poll(() => capture.running).toBe(true);
  // Words nothing places bring the kinds to pick from.
  clock.eachRead(() => void capture.show({ lines: BEHIND.map((text) => ({ text })) }));
  (
    await found(() => document.querySelector<HTMLInputElement>('input[name="scan-kind"][value="label"]'))
  ).click();
  await expect.poll(() => document.querySelector("[data-scan-kind=label]")).not.toBeNull();
  await clock.passes(2000);
  await photoOf(...CUFF);
  await expect.poll(() => taken(SCANNER)).toBe(1);
  await expect.poll(() => capture.running).toBe(true);
  phone.reads[0]!(cuff({ systolic: 121, diastolic: 79, heartRate: 66 }));
  await userEvent.click(inScan("Done"));
  await expect.poll(() => document.querySelector(SCANNER)).toBeNull();
  await expect.poll(lines).toEqual(["device"]);
});

test("with the label named by hand, its own blurred photo is no device's: it says so, and the camera runs on", async () => {
  await open(BOTH);
  await expect.poll(() => capture.running).toBe(true);
  clock.eachRead(() => void capture.show({ lines: BEHIND.map((text) => ({ text })) }));
  (
    await found(() => document.querySelector<HTMLInputElement>('input[name="scan-kind"][value="label"]'))
  ).click();
  await expect.poll(() => document.querySelector("[data-scan-kind=label]")).not.toBeNull();
  const starts = capture.starts;
  capture.still = { ...textOf({ lines: [{ text: "Blurred" }] }), pages: 1, pagesRead: 1 };
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 40;
  capture.photo = canvas.toDataURL("image/jpeg").split(",")[1]!;
  await userEvent.click(inScan("Take Photo"));
  await expect.poll(() => document.querySelector(`${SCANNER} [role=alert]`)?.textContent).toBeTruthy();
  expect([capture.running, capture.starts, phone.reads.length]).toEqual([true, starts, 0]);
});

/** The page hides, or is back in front. */
const turns = (state: "hidden" | "visible") => {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
};
/** A box in hand after a cuff's photo, then Take Photo: the phone's own camera covers the page, and closes. */
const cameraOverBox = async () => {
  await open(BOTH);
  await boxAsksPhoto();
  await photoOf(...CUFF);
  await expect.poll(() => phone.reads.length).toBe(1);
  await expect.poll(fieldsRead).toBeGreaterThan(0);
  clock.eachRead(() => false);
  onTestFinished(() => void Reflect.deleteProperty(document, "visibilityState"));
  const opened = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => undefined);
  await userEvent.click(inScan("Take Photo"));
  expect(opened).toHaveBeenCalledOnce();
  opened.mockRestore();
  turns("hidden");
  turns("visible");
};

test("the phone's own camera over the page, with a box in hand, forgets nothing of the box: Done keeps it", async () => {
  await cameraOverBox();
  // A photo with nothing in it leaves the box for Done too.
  await photoOf("Kitchen calendar");
  phone.reads[0]!(cuff({ systolic: 121, diastolic: 79, heartRate: 66 }));
  await expect.element(inScan("Done")).toBeEnabled();
  await userEvent.click(inScan("Done"));
  await expect.poll(() => document.querySelector(SCANNER)).toBeNull();
  await expect.poll(() => lines().sort()).toEqual(["device", "medicationLabel"]);
});

test("the app left with a box in hand, the phone's camera closed before: what was read of the box is forgotten", async () => {
  await cameraOverBox();
  turns("hidden");
  await expect.poll(fieldsRead).toBe(0);
});

test("a page change under a device's open check keeps the number typed there, saved by nobody", async () => {
  const device = await open(BOTH);
  await wordless();
  await expect.poll(() => taken(SCANNER)).toBe(1);
  // Read as a cuff, and no number came: each is typed.
  phone.reads[0]!(cuff({}));
  await userEvent.click(inScan("Done"));
  const box = (key: string) => getByCss(`[data-scan-ask="0-${key}"] [data-scan-other-box]`);
  await userEvent.fill(box("systolic"), "121");
  await userEvent.fill(box("diastolic"), "79");
  // More digits may follow, so the box holds it still: 25 may yet be 250.
  await userEvent.fill(box("heartRate"), "25");
  changePage(LIST.replace("/list", "/schedule"));
  await expect.poll(() => document.querySelector("[data-quick-entry]")).toBeNull();
  expect(await vitals(device)).toEqual([]);
  await userEvent.click(page.getByRole("button", { name: "Jot, 1 waiting", exact: true }));
  await userEvent.click(inJot(/^Blood pressure/));
  await expect.poll(() => review()?.textContent).toMatch(/121\/79.*25/);
});

test("a number only begun in a device's open check is back in its box after a page change, and no reading's", async () => {
  await open(BOTH);
  await wordless();
  await expect.poll(() => taken(SCANNER)).toBe(1);
  phone.reads[0]!(cuff({}));
  await userEvent.click(inScan("Done"));
  const box = () => getByCss('[data-scan-ask="0-systolic"] [data-scan-other-box]');
  // Under what a pressure can be: 12 on its way to 121.
  await userEvent.fill(box(), "12");
  changePage(LIST.replace("/list", "/schedule"));
  await expect.poll(() => document.querySelector("[data-quick-entry]")).toBeNull();
  await userEvent.click(page.getByRole("button", { name: "Jot, 1 waiting", exact: true }));
  await userEvent.click(inJot(/^Blood pressure/));
  await expect.element(box()).toHaveValue("12");
});

test("a device and a list wait in one list in the order scanned; Check all walks the devices' step, then the list's, and Cancel leaves the list a row", async () => {
  const device = await open(BOTH);
  await wordless();
  await expect.poll(() => taken(SCANNER)).toBe(1);
  phone.reads[0]!(cuff({ systolic: 121, diastolic: 79, heartRate: 66 }));
  const list = MEDICATION_PAGES.find((one) => one.id === "PortalList")!;
  await photoOf(...list.lines.map(({ text }) => text));
  // The list is a row at once, beside the device's, and is read behind the camera.
  await expect.poll(() => document.querySelectorAll(`${SCANNER} [data-scan-kept]`).length).toBe(2);
  // Done walks what waits: the devices' readings first, as one step. Skip keeps them.
  await userEvent.click(inScan("Done"));
  await expect.poll(() => document.querySelector("[data-scan-step]")?.textContent).toBe("1 of 2");
  expect(document.querySelectorAll("[data-scan-card]")).toHaveLength(1);
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await expect.poll(() => document.querySelector("[data-scan-step]")?.textContent).toBe("2 of 2");
  expect(document.querySelector("[data-scan-card]")).toBeNull();
  await page.getByRole("button", { name: "Cancel" }).last().click();
  await expect.poll(review).toBeNull();
  // One list, the newest on top: the list was scanned after the device.
  await expect.poll(lines).toEqual(["medicationList", "device"]);

  await page.getByRole("button", { name: "Check all", exact: true }).click();
  await expect.poll(() => document.querySelectorAll("[data-scan-card]").length).toBe(1);
  expect(await vitals(device)).toEqual([]);
  await page.getByRole("button", { name: /^Save/ }).click();
  await expect.poll(async () => (await vitals(device)).length).toBe(1);
  // On to the list's own check; Cancel there leaves it a row.
  await expect.poll(() => !!review() && !document.querySelector("[data-scan-card]")).toBe(true);
  await page.getByRole("button", { name: "Cancel" }).last().click();
  await expect.poll(review).toBeNull();
  await expect.poll(lines).toEqual(["medicationList"]);
});

/** Photos' words wait to be read until what this gives back is called. */
const slowWords = () => {
  let go = () => {};
  capture.readWait = new Promise((done) => (go = done));
  return () => go();
};
const rowsIn = (within: string) => document.querySelectorAll(`${within} [data-scan-item]`).length;
const quickDone = async () =>
  userEvent.click(page.elementLocator(await found(() => document.querySelector("[data-quick-done]"))));

test("a device's photo still read when Jot closes waits, and is a device's row once Jot is back", async () => {
  await open(BOTH);
  const go = slowWords();
  await photoOf();
  await expect.poll(() => rowsIn(SCANNER)).toBe(1);
  await userEvent.click(inScan("Done"));
  await expect.poll(() => document.querySelector(SCANNER)).toBeNull();
  await quickDone();
  await expect.poll(() => document.querySelector("[data-quick-entry]")).toBeNull();
  go();
  // Read with Jot closed, it goes to no list that is gone: it still waits.
  await expect.element(page.getByRole("button", { name: "Jot, 1 waiting", exact: true })).toBeVisible();
  expect(phone.reads).toHaveLength(0);
  await page.getByRole("button", { name: "Jot, 1 waiting", exact: true }).click();
  await expect.poll(() => phone.reads.length).toBe(1);
  await expect.poll(lines).toEqual(["device"]);
});

test("two photos still read at Done become devices: their one check saves both, and no empty check follows", async () => {
  const device = await open(BOTH);
  const go = slowWords();
  await photoOf();
  await expect.poll(() => rowsIn(SCANNER)).toBe(1);
  await photoOf();
  await expect.poll(() => rowsIn(SCANNER)).toBe(2);
  await userEvent.click(inScan("Done"));
  go();
  await expect.poll(() => phone.reads.length).toBe(2);
  phone.reads[0]!(cuff({ systolic: 121, diastolic: 79, heartRate: 66 }));
  phone.reads[1]!(cuff({ systolic: 118, diastolic: 76, heartRate: 64 }));
  await expect.poll(() => document.querySelectorAll('[data-scan-card="read"]').length).toBe(2);
  await page.getByRole("button", { name: /^Save/ }).click();
  await expect.poll(async () => (await vitals(device)).length).toBe(2);
  await expect.poll(review).toBeNull();
  await expect.poll(lines).toEqual([]);
});

test("a photo taken away while still read keeps its Undo when it turns out a device's, and Undo has it read", async () => {
  await open(BOTH);
  const go = slowWords();
  await photoOf();
  await expect.poll(() => rowsIn(SCANNER)).toBe(1);
  await userEvent.click(inScan("Remove"));
  await expect.element(inScan("Undo")).toBeVisible();
  go();
  // The photo after it is read, so this one's words were too; its row still offers its Undo.
  await photoOf();
  await expect.poll(() => phone.reads.length).toBe(1);
  await userEvent.click(inScan("Undo"));
  await expect.poll(() => phone.reads.length).toBe(2);
  await expect.poll(() => taken(SCANNER)).toBe(2);
});

test("a fault in telling a device's photo keeps its words, and the next photo is read all the same", async () => {
  await open(BOTH);
  const said = vi.spyOn(console, "error").mockImplementation(() => {});
  phone.faulty = true;
  await photoOf("Kitchen calendar", "Tuesday market");
  await expect.poll(() => said.mock.calls.length).toBe(1);
  phone.faulty = false;
  await wordless();
  await expect.poll(() => rowsIn(SCANNER)).toBe(2);
  await userEvent.click(inScan("Done"));
  await page.getByRole("button", { name: "Cancel" }).last().click();
  await expect.poll(lines).toEqual(["device", "note"]);
  said.mockRestore();
});

/** The device's part of the how-to, which its row on the opening screen opens. */
const deviceTile = () => document.querySelector<HTMLElement>('[data-scan-how-to-kind="device"]');
const askHow = async () =>
  userEvent.click(await found(() => document.querySelector<HTMLElement>('[data-scan-guide-kind="device"]')));

test("a phone that could read devices says how in the opening screen", async () => {
  phone.missing = "notReady";
  await open([]);
  await askHow();
  await expect.poll(() => deviceTile()?.dataset.notOnPhone).toBe("notReady");
  expect(deviceTile()?.textContent).toContain("type the numbers");
});

test("a phone that reads no device: the opening screen names none and says to type, whether or not the phone ever could (B-3725); three devices' photos are rows with their times, checked first and typed; a label's photo is none", async () => {
  phone.missing = "unsupported";
  const device = await open([]);
  await askHow();
  await expect.poll(() => deviceTile()?.textContent).toContain("type the numbers");
  expect(deviceTile()?.textContent).not.toMatch(/cuff|oximeter|thermometer|scale/i);
  // It never starts with an empty list.
  expect(deviceTile()?.querySelectorAll("p")[1]?.textContent).toMatch(/^\p{L}/u);
  expect(deviceTile()?.dataset.notOnPhone).toBeUndefined();
  expect(document.querySelectorAll("[data-scan-guide-kind]").length).toBeGreaterThan(1);
  // The camera runs on for whatever comes.
  expect(capture.running).toBe(true);

  /** The scanner's rows by name, the newest first. Each photo is read before the next: the stand-in holds one's words. */
  const names = () =>
    [...document.querySelectorAll(`${SCANNER} [data-scan-item-name]`)].map((one) => one.textContent);
  await photoOf(...CUFF);
  await expect.poll(names).toEqual(["Blood pressure"]);
  const list = MEDICATION_PAGES.find((one) => one.id === "PortalList")!;
  await photoOf(...list.lines.map(({ text }) => text));
  await expect.poll(names).toEqual(["Medication list", "Blood pressure"]);
  await photoOf(...CUFF);
  await expect.poll(names).toEqual(["Blood pressure", "Medication list", "Blood pressure"]);
  await photoOf();
  await expect.poll(names).toEqual(["Device photo", "Blood pressure", "Medication list", "Blood pressure"]);
  expect(phone.reads).toHaveLength(0);
  await userEvent.click(inScan("Done"));
  await expect.poll(() => document.querySelector("[data-scan-step]")?.textContent).toBe("1 of 2");
  // One card at a time, all three counted.
  await expect
    .poll(() => document.querySelector("[data-scan-review] [data-scan-to-check]")?.textContent)
    .toContain("3 to check");
  expect(document.querySelectorAll("[data-scan-card]")).toHaveLength(1);
  await page.getByRole("button", { name: "Cancel" }).last().click();
  await expect.poll(review).toBeNull();
  // One list, each where it was taken.
  await expect.poll(lines).toEqual(["device", "device", "medicationList", "device"]);
  await page.getByRole("button", { name: "Check all", exact: true }).click();
  // The words round their screens named two of them; the third says nothing, and is no device after all.
  for (const [ask, value] of [
    ["0-systolic", "121"],
    ["0-diastolic", "79"],
    ["0-heartRate", ""],
    ["1-systolic", "118"],
    ["1-diastolic", "76"],
    ["1-heartRate", ""],
  ] as const) {
    const box = getByCss(`[data-scan-ask="${ask}"] [data-scan-other-box]`);
    if (value) await userEvent.fill(box, value);
    else {
      await expect.element(box).toBeVisible();
      await page.getByRole("button", { name: "Leave out" }).click();
    }
  }
  await userEvent.click(
    page
      .elementLocator(await found(() => document.querySelector<HTMLElement>('[data-scan-card="ask"]')))
      .getByRole("button", { name: "Remove this photo" }),
  );
  await page.getByRole("button", { name: /^Save/ }).click();
  await expect.poll(async () => (await vitals(device)).length).toBe(2);
  expect(phone.reads).toHaveLength(0);
});

test("a cuff's words in view say a device at once, and tap after tap of the shutter is a photo each with the camera live (B-4036, B-4037)", async () => {
  await open(BOTH);
  await expect.poll(() => capture.running).toBe(true);
  // From the first moment the opening screen says what a device takes (B-4045).
  await expect
    .poll(() => document.querySelector('[data-scan-guide-kind="device"]')?.textContent)
    .toContain("Photo");
  capture.show({ lines: CUFF.map((text) => ({ text })) });
  await expect.element(page.getByText("This looks like a device. Take a photo.")).toBeVisible();
  await expect
    .poll(() => document.querySelector("[data-scan-kind]")?.getAttribute("data-scan-kind"))
    .toBe("device");

  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 40;
  canvas.getContext("2d")!.fillRect(0, 0, 40, 40);
  capture.photo = canvas.toDataURL("image/jpeg").replace(/^[^,]*,/, "");
  // More than the five after which a scanner once jammed.
  for (let tap = 1; tap <= 6; tap += 1) {
    await userEvent.click(inScan("Take Photo"));
    await expect.poll(() => taken(SCANNER)).toBe(tap);
    expect([capture.running, capture.held]).toEqual([true, false]);
    await userEvent.click(inScan("Done, scan another"));
  }
  // Not one was read for words: each went to the device's reader as it came.
  expect(capture.read).toEqual([]);
  expect(phone.reads).toHaveLength(6);
  // The words in view named a cuff: the reader is told, and need not ask the model which device it is.
  expect(new Set(phone.seen)).toEqual(new Set(["cuff"]));
  // A photo chosen while those words are in view is not what the camera sees: it is given no kind of theirs.
  await wordless();
  await expect.poll(() => phone.reads.length).toBe(7);
  expect(phone.seen.at(-1) ?? null).toBeNull();
});

test("a printed list that names a pressure and a pulse is a page in view, never a device by those words", async () => {
  await open(BOTH);
  await expect.poll(() => capture.running).toBe(true);
  const list = MEDICATION_PAGES.find((one) => one.id === "PortalList")!;
  capture.show({ lines: [...list.lines, { text: "Blood pressure mmHg" }, { text: "Pulse bpm" }] });
  await expect
    .poll(() => document.querySelector("[data-scan-kind]")?.getAttribute("data-scan-kind"))
    .toBe("page");
});

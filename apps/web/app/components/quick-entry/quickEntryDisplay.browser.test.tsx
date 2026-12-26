import type { DisplayKind } from "@caretook/data/domain";
import type { DisplayRead } from "~/lib/scan/displayRead";

import { MEDICATION_PAGES } from "@caretook/data/scan-pages";
import { beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { dropDisplaysAside } from "~/lib/scan/displayQueue";
import { dropWaitingScans } from "~/lib/scan/waitingScans";
import { LIST, MEDICATION_ROUTES, world } from "~/routes/app/groups/medications/medicationWorld";
import { renderWithDevice } from "../../../test/device";
import { found } from "../../../test/found";
import { capture, onPhone, textOf } from "../../../test/standInCapture";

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

// Jot's scanner where the phone reads devices' screens: a photo nothing places is a device's, it waits in the
// strip while the scanner runs on, Done opens the shared check over it, and one Save makes the reading. The
// reader is a stand-in whose answers the test gives. Every number is made up.

const phone = vi.hoisted(() => ({
  kinds: [] as readonly DisplayKind[],
  reads: [] as ((said: DisplayRead) => void)[],
}));
vi.mock("~/lib/scan/displayRead", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  useDisplayKinds: () => phone.kinds,
  useDisplayMissing: () => null,
  readDisplay: () => new Promise<DisplayRead>((answer) => phone.reads.push(answer)),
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
    route: MEDICATION_ROUTES,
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
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  const files = new DataTransfer();
  files.items.add(new File([blob!], "photo.png", { type: "image/png" }));
  const input = await found(() => document.querySelector<HTMLInputElement>("[data-scan-photo]"));
  input.files = files.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
};
/** A photo with no words in it. */
const wordless = () => photoOf();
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
/** The toast's Undo, tapped once and at once: Jot opened a moment ago. */
const tapUndo = async () => {
  const undo = await found(() =>
    [...document.querySelectorAll<HTMLElement>("[data-toast] button")].find(
      (one) => one.textContent === "Undo",
    ),
  );
  undo.click();
  await expect.poll(() => document.querySelector("[data-toast]:not([data-exiting])")).toBeNull();
};
const taken = (within: string) => document.querySelectorAll(`${within} [data-display-photo]`).length;
const vitals = (device: Awaited<ReturnType<typeof open>>) =>
  device.query<{ readings: string }>(
    "SELECT json_extract(details, '$.readings') AS readings FROM timeline_entry WHERE kind = 'vital' AND deleted_at IS NULL",
  );

beforeEach(() => {
  capture.reset();
  dropWaitingScans();
  dropDisplaysAside();
  phone.reads = [];
});

test("a device's photo on Jot's scanner waits in the strip, is checked over the scanner and saved as one reading", async () => {
  const device = await open(BOTH);
  await wordless();
  await expect.poll(() => taken("[data-scan-devices]")).toBe(1);
  phone.reads[0]!(cuff({ systolic: 121, diastolic: 79, heartRate: 66 }));

  await userEvent.click(inScan("Done"));
  await expect.poll(() => document.querySelectorAll("[data-scan-card]").length).toBe(1);
  // The check stands in the scanner's place, its camera stopped; and it is seen, though the camera ran behind
  // a hidden page a moment before.
  expect(document.querySelector("[data-scan-screen]")).toBeNull();
  await expect.element(page.getByRole("button", { name: /^Save/ })).toBeVisible();
  // Cancel goes back to the scanner with the photo kept.
  await page.getByRole("button", { name: "Cancel" }).last().click();
  await expect.poll(() => document.querySelector("[data-scan-review]")).toBeNull();
  await expect.poll(() => document.querySelector("[data-scan-screen]")).not.toBeNull();
  await expect.poll(() => taken("[data-scan-devices]")).toBe(1);
  expect(await vitals(device)).toEqual([]);

  await userEvent.click(inScan("Done"));
  await page.getByRole("button", { name: /^Save/ }).click();
  await expect.poll(async () => (await vitals(device)).length).toBe(1);
  expect((await vitals(device))[0]?.readings).toContain("121");
  await expect.poll(() => taken("[data-scan-devices]")).toBe(0);
});

test("Cancel on Jot's scanner drops the devices' photos behind a toast, and its Undo opens the scanner on them again (B-3989)", async () => {
  const device = await open(BOTH);
  await wordless();
  await expect.poll(() => taken("[data-scan-devices]")).toBe(1);
  phone.reads[0]!(cuff({ systolic: 121, diastolic: 79, heartRate: 66 }));

  await userEvent.click(inScan("Cancel"));
  await expect.poll(() => document.querySelector("[data-scan-screen]")).toBeNull();
  expect(document.querySelector("[data-display-photo]")).toBeNull();
  await expect.element(page.getByText("1 photo dropped")).toBeVisible();
  // The scanner is up again with the photo in its strip, and it saves as it would have.
  await tapUndo();
  await expect.poll(() => taken("[data-scan-devices]")).toBe(1);
  await userEvent.click(inScan("Done"));
  await page.getByRole("button", { name: /^Save/ }).click();
  await expect.poll(async () => (await vitals(device)).length).toBe(1);
  expect((await vitals(device))[0]?.readings).toContain("121");
});

test("photos a Cancel dropped are gone once the scanner is opened again with no Undo", async () => {
  await open(BOTH);
  await wordless();
  await expect.poll(() => taken("[data-scan-devices]")).toBe(1);
  await userEvent.click(inScan("Cancel"));
  await expect.poll(() => document.querySelector("[data-scan-screen]")).toBeNull();
  await userEvent.click(page.getByRole("button", { name: "Scan a label, a list or a report" }));
  await found(() => document.querySelector("[data-scan-screen]"));
  expect(document.querySelector("[data-display-photo]")).toBeNull();
  // The scanner closed again with nothing taken, the first toast's Undo, tapped late, brings nothing back and opens no scanner.
  await userEvent.click(inScan("Cancel"));
  await expect.poll(() => document.querySelector("[data-scan-screen]")).toBeNull();
  await tapUndo();
  await expect.poll(() => document.querySelector("[data-toast]")).toBeNull();
  expect(document.querySelector("[data-scan-screen]")).toBeNull();
  // And the next scan starts with none.
  await userEvent.click(page.getByRole("button", { name: "Scan a label, a list or a report" }));
  await found(() => document.querySelector("[data-scan-screen]"));
  expect(document.querySelector("[data-display-photo]")).toBeNull();
});

test("a phone that reads no device: a photo with no words is said to have none, and nothing is taken", async () => {
  await open([]);
  await wordless();
  await expect.poll(() => document.querySelector("[data-scan-screen] [role=alert]")).not.toBeNull();
  expect(phone.reads).toHaveLength(0);
  expect(document.querySelector("[data-display-photo]")).toBeNull();
});

test("a cuff's photo, its printed words and the things behind it in view, is a device's and never a medicine label (B-4037, B-4038)", async () => {
  await open(BOTH);
  await photoOf(...CUFF, ...BEHIND);
  await expect.poll(() => taken("[data-scan-devices]")).toBe(1);
  expect(phone.reads).toHaveLength(1);
  // Nothing was kept of it as words, the camera runs on, and its picture is not held.
  expect(document.querySelector("[data-scan-screen]")?.textContent).not.toMatch(/medicine label|Bystolic/);
  await expect.poll(() => capture.running && !capture.held).toBe(true);
  await expect.element(inScan("Take a photo")).toBeEnabled();
});

test("a cuff's words in view say a device at once, and 20 taps of the shutter are 20 photos with the camera live (B-4036, B-4037)", async () => {
  await open(BOTH);
  await expect.poll(() => capture.running).toBe(true);
  // From the first moment the line under the picture says what a device takes.
  await expect
    .element(page.getByText("For a device, a list or a report, take a photo.", { exact: false }))
    .toBeVisible();
  capture.show({ lines: CUFF.map((text) => ({ text })) });
  await expect.element(page.getByText("This looks like a device. Take a photo.")).toBeVisible();
  await expect
    .poll(() => document.querySelector("[data-scan-kind]")?.getAttribute("data-scan-kind"))
    .toBe("device");

  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 40;
  canvas.getContext("2d")!.fillRect(0, 0, 40, 40);
  capture.photo = canvas.toDataURL("image/jpeg").replace(/^[^,]*,/, "");
  for (let tap = 1; tap <= 20; tap += 1) {
    await userEvent.click(inScan("Take a photo"));
    await expect.poll(() => taken("[data-scan-devices]")).toBe(tap);
    expect([capture.running, capture.held]).toEqual([true, false]);
  }
  // Not one was read for words: each went to the device's reader as it came.
  expect(capture.read).toEqual([]);
  expect(phone.reads).toHaveLength(20);
});

test("a printed list that names a pressure and a pulse is a page in view, never a device by those words", async () => {
  await open(BOTH);
  await expect.poll(() => capture.running).toBe(true);
  const list = MEDICATION_PAGES.find((one) => one.id === "PortalList")!;
  capture.show({ lines: [...list.lines, { text: "Blood pressure mmHg" }, { text: "Pulse bpm" }] });
  await expect
    .poll(() => document.querySelector("[data-scan-kind]")?.getAttribute("data-scan-kind"))
    .toBe("page");
  expect(document.querySelector("[data-scan-screen]")?.textContent).not.toContain("This looks like a device");
});

import type { DeviceOptions } from "../../../../../test/device";
import type { FixtureLabel } from "@caretook/data/scan-labels";
import type * as DirectionsSay from "~/lib/medications/directionsSay";

import { scan as scanText } from "@caretook/data/i18n";
import { SCAN_LABELS } from "@caretook/data/scan-labels";
import { MEDICATION_PAGES, TYPED_LIST } from "@caretook/data/scan-pages";
import { OWN_CHANGE_MS } from "@caretook/ui";
import { beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { textOf } from "~/lib/i18n/text";
import { clearFlagOverrides, setFlagOverride } from "~/lib/app-shell/flags";
import { renderWithDevice } from "../../../../../test/device";
import { allergy, fx, medicationPass, TEST_TIME_ZONE } from "../../../../../test/fixtures";
import { encoded } from "../../../../../test/encoded";
import { found, waitUntil } from "../../../../../test/found";
import { pasteText } from "../../../../../test/pasteText";
import { scanClock } from "../../../../../test/scanClock";
import { capture, onPhone, textOf as inPlace } from "../../../../../test/standInCapture";
import { fieldsRead, scanCue, turnLabel } from "../../../../../test/turnLabel";
import {
  closeQuickEntry,
  offerQuickEntry,
  openQuickEntry,
  quickEntryIsOpen,
} from "~/lib/assistant/quickEntryOpen";
import { updateMedication } from "~/lib/medications/medications.sync";
import { REFILL_FIELDS } from "~/lib/medications/refillUpdate";
import { markAdded, dropWaitingScans, scansNow } from "~/lib/scan/waitingScans";
import * as setupMedications from "../setup/medications/route";
import {
  dialogButton,
  field,
  FORM,
  formTabMarker,
  LIST,
  MEDICATION_ROUTES,
  pickerChip,
  pickerInput,
  SCHEDULE,
  SHEET,
  showFormTab,
  submit,
  world,
} from "./medicationWorld";

vi.mock("@capacitor/core", () => import("../../../../../test/standInCapture"));
vi.mock("@capacitor/app", () => import("../../../../../test/standInCapture"));
vi.mock("capacitor-secure-storage-plugin", () => import("../../../../../test/emptyKeychain"));
/** The reader of corrected directions, which can be made to fail as a chunk that can't be fetched does. */
const reader = vi.hoisted(() => ({ gone: false }));
vi.mock("~/lib/medications/directionsSay", async (original) => {
  const { directionsSay } = await original<typeof DirectionsSay>();
  return {
    directionsSay: (...asked: Parameters<typeof directionsSay>) => {
      if (reader.gone) throw new Error("no connection");
      return directionsSay(...asked);
    },
  };
});
// The phone's SQLite: the browser's, which has the same class.
vi.mock("@powersync/capacitor", async () => ({
  PowerSyncDatabase: (await import("@powersync/web")).PowerSyncDatabase,
}));

// Scan label on Add medication: a made-up label in front of a stand-in camera
// fills the form, marked, and nothing is written until Save. What each label
// says is the rules' own test's (packages/data/src/domain/scan).

const label = (id: string) => SCAN_LABELS.find((one) => one.id === id)!;
/** A label with these lines more. */
const withLines = (id: string, ...lines: string[]): Pick<FixtureLabel, "lines"> => ({
  lines: [...label(id).lines, ...lines.map((text) => ({ text, size: "body" as const }))],
});
const open = async (options: Partial<DeviceOptions> = {}) => {
  onPhone();
  const device = await renderWithDevice({
    route: MEDICATION_ROUTES,
    url: `${LIST}/new`,
    role: "caretaker",
    fixtures: [world()],
    ...options,
  });
  return device;
};
const scanButton = () => page.getByRole("button", { name: "Scan", exact: true });
/** Scans a bottle until it has its `fields`, then Done. */
const scan = async (fields: number, label: Parameters<typeof capture.turn>[0]) => {
  await userEvent.click(scanButton());
  await scanOn(fields, label);
};
/** The same once the scanner is opened, by whichever button. */
const scanOn = async (fields: number, label: Parameters<typeof capture.turn>[0]) => {
  await expect.poll(() => capture.running).toBe(true);
  await turnLabel(fields, label);
  await done();
};
const done = async () => {
  await userEvent.click(page.getByRole("button", { name: "Done" }));
  await waitUntil(() => !document.querySelector("[data-scan-screen]"), "the scan closed");
  await toForm();
};
/** A label scanned into an empty form stops at its quick check: "More details" is the way on to the form. */
const toForm = async () => {
  const more = document.querySelector<HTMLElement>("[data-scan-more]");
  if (!more) return;
  await userEvent.click(more);
  await waitUntil(() => !document.querySelector("[data-scan-more]"), "the check closed");
};
const marked = () =>
  [...(FORM()?.querySelectorAll<HTMLElement>("[data-scanned]") ?? [])].map(
    (one) => one.querySelector<HTMLElement>("[name]")?.getAttribute("name") ?? "?",
  );
const scheduleIs = () => FORM()?.querySelector<HTMLInputElement>('[name="scheduleType"]:checked')?.value;
const saved = (device: Awaited<ReturnType<typeof open>>, name: string) =>
  device.query<Record<string, unknown>>(
    "SELECT *, json_extract(ingredients, '$.lines[0].strength') AS strength FROM medication WHERE name = ?",
    [name],
  );

/** A photo of these rows chosen on the scan's screen. */
const choosePhoto = async (...rows: string[]) => {
  capture.still = { ...inPlace({ lines: rows.map((text) => ({ text })) }), pages: 1, pagesRead: 1 };
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 40;
  canvas.getContext("2d")!.fillRect(0, 0, 40, 40);
  const files = new DataTransfer();
  files.items.add(new File([encoded(canvas)], "photo.png", { type: "image/png" }));
  const input = await found(() => document.querySelector<HTMLInputElement>("[data-scan-photo]"));
  input.files = files.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
};

let clock: ReturnType<typeof scanClock>;
beforeEach(() => {
  capture.reset();
  clock = scanClock();
});

// The user, 2026-12-24: "realistically done, scan another should work no matter where it is opened from".
describe("one scan after another, where the frame offers Jot", () => {
  const inScan = (name: string) =>
    page
      .elementLocator(document.querySelector("[data-scan-screen]")!)
      .getByRole("button", { name, exact: true });
  const waiting = () => scansNow().filter((one) => one.found);
  const offered = () => {
    onTestFinished(offerQuickEntry(true));
    onTestFinished(dropWaitingScans);
    onTestFinished(closeQuickEntry);
  };
  const keptRows = () => document.querySelectorAll("[data-scan-screen] [data-scan-kept]").length;
  /** Label A's bottle scanned from the open form and kept, the camera on for the next. */
  const keepOne = async () => {
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    await turnLabel(8, label("A"));
    await userEvent.click(inScan("Done, scan another"));
    await expect.poll(keptRows).toBe(1);
  };
  /** A second bottle after it, and Done. */
  const scanLast = async () => {
    await expect.poll(() => (capture.show(label("B")), fieldsRead())).toBeGreaterThan(5);
    await userEvent.click(inScan("Done"));
    await waitUntil(() => !document.querySelector("[data-scan-screen]"), "the scan to close");
  };
  const addAll = () => {
    for (const one of waiting()) markAdded(one.id, { id: `made-up-${one.id}`, label: "Added" });
  };

  // B-4041: "photos should always go straight to more scanning for lists, like devices".
  test("a list's photo is kept and the camera runs on, with no stop to tap away", async () => {
    offered();
    await open();
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    const list = MEDICATION_PAGES.find((one) => one.id === "PortalList")!;
    capture.still = { lines: [...list.lines], barcodes: [], pages: 1, pagesRead: 1 };
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 40;
    canvas.getContext("2d")!.fillRect(0, 0, 40, 40);
    const files = new DataTransfer();
    files.items.add(new File([encoded(canvas)], "photo.png", { type: "image/png" }));
    const input = await found(() => document.querySelector<HTMLInputElement>("[data-scan-photo]"));
    input.files = files.files;
    let go = () => {};
    capture.readWait = new Promise<void>((done) => (go = done));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    // Here the page is read first, and the wait shows the photo as Jot's list does.
    await found(() =>
      document.querySelector("[data-scan-screen] [role=status] [data-display-photo=reading]"),
    );
    go();
    await expect.poll(() => document.querySelectorAll("[data-scan-kept]").length).toBe(1);
    expect(document.querySelector("[data-scan-taken]")).toBeNull();
    await expect.poll(() => [capture.running, capture.held]).toEqual([true, false]);
    await expect.element(inScan("Done")).toBeEnabled();
    await userEvent.click(inScan("Done, scan another"));
    await expect.element(inScan("Take Photo")).toBeEnabled();
  });

  test("one bottle and Done is its quick check, as before, and nothing waits in Jot", async () => {
    offered();
    await open();
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    await turnLabel(8, label("A"));
    await expect.element(inScan("Done, scan another")).toBeEnabled();
    await userEvent.click(inScan("Done"));
    await found(() => document.querySelector("[data-scan-more]"));
    expect(waiting()).toEqual([]);
    expect(quickEntryIsOpen()).toBe(false);
  });

  /** Jot's sheet, closed, has gone from over the form, which is there to use: one on its way out opens no tab. */
  const formStays = async (device: Awaited<ReturnType<typeof open>>) => {
    await waitUntil(() => !!FORM() && !FORM()!.closest("[inert]"), "Jot's sheet to go");
    await device.settle();
    await showFormTab("Refills");
    expect(device.location()).not.toBe(LIST);
  };

  test("a kept bottle's x takes it away, with Undo in its place, as in Jot's list; two wait in Jot, opened over the form, which stays while they wait and closes, untouched, once they are added", async () => {
    offered();
    const device = await open();
    await keepOne();
    await userEvent.click(
      page
        .elementLocator(await found(() => document.querySelector<HTMLElement>("[data-scan-screen]")))
        .getByRole("button", { name: /^Remove / }),
    );
    await expect.poll(keptRows).toBe(0);
    expect(waiting().filter((one) => !one.removed)).toEqual([]);
    await userEvent.click(inScan("Undo"));
    await expect.poll(keptRows).toBe(1);
    expect(waiting().filter((one) => !one.removed)).toHaveLength(1);

    await scanLast();
    // No check of the form's own: both are Jot's lines, and the form is where it was, under Jot.
    expect(document.querySelector("[data-scan-more]")).toBeNull();
    expect(waiting().map((one) => one.as)).toEqual(["medicationLabel", "medicationLabel"]);
    expect(quickEntryIsOpen()).toBe(true);
    expect(FORM()).not.toBeNull();
    closeQuickEntry();
    await formStays(device);
    expect(waiting().length).toBe(2);

    // Back in Jot they are added, as its "Check 2" does, and Jot closed.
    openQuickEntry();
    addAll();
    closeQuickEntry();
    await expect.poll(() => !SHEET() && device.location()).toBe(LIST);
  });

  test("a form with the person's own words in it stays after its scans are added", async () => {
    offered();
    const device = await open();
    await userEvent.fill(await found(() => field("name")), "Made-up medicine");
    await userEvent.keyboard("{Escape}");
    await keepOne();
    await scanLast();
    addAll();
    closeQuickEntry();
    await formStays(device);
    expect(field("name")?.value).toBe("Made-up medicine");
  });

  // The user, on the phone, 2026-12-25, from this door: "it jammed up after 5 readings and wouldn't scan
  // anymore" (B-3834).
  /** Label A's bottle with these changes: another medicine or number, rows turned out of view. */
  const bottle = ({ drug, rx, without = [] }: { drug?: string; rx?: string; without?: string[] }) => ({
    lines: label("A")
      .lines.map((line) =>
        drug && line.text.startsWith("LISINOPRIL")
          ? { ...line, text: drug }
          : rx && line.text.startsWith("Rx#")
            ? { ...line, text: `Rx# ${rx}` }
            : line,
      )
      .filter((line) => !without.some((start) => line.text.startsWith(start))),
  });
  const fieldSays = (name: string) =>
    [...document.querySelectorAll("[data-scan-field]")].find((one) => one.textContent.startsWith(name))
      ?.textContent ?? "";
  test("a scan that says to stop while it is being handed over leaves the camera running, and each bottle after it is a scan of its own", async () => {
    offered();
    await open();
    // The phone's answer to the hand-over's one question comes when the test says.
    const { sort } = capture;
    let answer = () => {};
    capture.sort = () => new Promise((resolve) => (answer = () => resolve({ failed: "unavailable" })));
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    await turnLabel(8, label("A"));
    await userEvent.click(inScan("Done, scan another"));
    // Long enough for a scan still reading to say it has enough.
    await clock.passes(3500);
    capture.sort = sort;
    answer();
    await expect.poll(keptRows).toBe(1);
    expect(capture.held).toBe(false);
    // Another medicine, the first one again under another number, and so on: past the five it jammed after.
    for (let nth = 1; nth <= 5; nth++) {
      const next = bottle({
        drug: nth % 2 ? "METFORMIN 500 MG TABLET" : "LISINOPRIL 10 MG TABLET",
        rx: `61044${10 + nth}`,
      });
      // With a prescriber too, each ends by itself, before its limit.
      await turnLabel(9, { lines: [...next.lines, { text: "DR. MIRA LARK" }] });
      expect(fieldSays("Rx number")).toContain(`61044${10 + nth}`);
      await userEvent.click(inScan("Done, scan another"));
      await expect.poll(() => waiting().length).toBe(nth + 1);
      expect(capture.held).toBe(false);
    }
  });

  test("the light burns on as a scan is handed over, and the next bottle of the same medicine and strength is read at once, its number not in view yet", async () => {
    offered();
    await open();
    await keepOne();
    const light = page.getByRole("button", { name: "Light", exact: true });
    expect(capture.light).toBe(true);
    await expect.element(light).toHaveAttribute("aria-pressed", "true");
    capture.show(bottle({ rx: "6104555", without: ["Rx#"] }));
    await expect.poll(fieldsRead).toBeGreaterThan(3);
    await expect
      .poll(() => (capture.show(bottle({ rx: "6104555" })), fieldSays("Rx number")))
      .toContain("6104555");
    expect(fieldSays("Name")).toContain("Lisinopril");
    await userEvent.click(light);
    await expect.poll(() => capture.light).toBe(false);
  });
});

describe("Scan label", () => {
  /** Scans label A into an empty form: its quick check is up. */
  const check = async () => {
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    await turnLabel(8, label("A"));
    await userEvent.click(page.getByRole("button", { name: "Done" }));
    await found(() => document.querySelector("[data-scan-more]"));
  };
  const value = (key: string) => document.querySelector<HTMLElement>(`[data-scan-value="${key}"]`);
  /** A button of the check: the sheet under it has an Add medication and a Cancel of its own. */
  const inCheck = (name: string) =>
    page
      .elementLocator(document.querySelector("[data-scan-review]")!)
      .getByRole("button", { name, exact: true });
  /** What the check added: the group already has one Lisinopril. */
  const added = async (
    device: Awaited<ReturnType<typeof open>>,
    before: readonly Record<string, unknown>[],
  ) =>
    (await saved(device, "Lisinopril")).filter(
      (one) => !one.deleted_at && !before.some((old) => old.id === one.id),
    );

  test("a label scanned into an empty form is checked on one screen and added from it, with its Undo", async () => {
    const device = await open();
    const before = await saved(device, "Lisinopril");
    await check();

    await expect.element(page.getByRole("heading", { name: "Medication label found" })).toBeVisible();
    expect(document.querySelector("[data-scan-lead]")?.textContent).toBe("Lisinopril 10 mg");
    // One record: nothing to tick, and no headings where nothing is asked.
    expect(document.querySelector('[data-scan-review] input[type="checkbox"]')).toBeNull();
    expect(document.querySelector("[data-scan-section]")).toBeNull();
    // The group has it, at this strength: the label is offered as its refill, before anything is added twice.
    expect(document.querySelector("[data-scan-refill]")).not.toBeNull();
    expect(document.querySelector("[data-scan-here-line]")).toBeNull();
    expect(document.querySelector('[data-scan-badge="here"]')).toBeNull();
    expect(value("name")?.textContent).toBe("Lisinopril");
    expect(value("strength")?.textContent).toContain("10 mg");
    // Never its directions, nor a word of them. What it can't be sure of has no mark here, but on what
    // Update would write over: it is counted once.
    expect(document.querySelector("[data-scan-review]")?.textContent).not.toMatch(/TAKE 1 TABLET/i);
    expect(document.querySelector("[data-scan-left-out]")).not.toBeNull();
    expect(document.querySelector("[data-scan-value] [data-doubt-mark]")).toBeNull();
    expect(Number(document.querySelector<HTMLElement>("[data-scan-elsewhere]")?.dataset.scanElsewhere)).toBe(
      document.querySelectorAll("[data-scan-also] [data-scan-value]").length,
    );
    expect(value("refillsLeft")?.textContent).toContain("2");
    // Under the name, the type it will be saved with (the label's number says a prescription).
    const under = [...document.querySelectorAll("[data-scan-under]")].map((line) => line.textContent ?? "");
    expect(under).toEqual(["Type: Prescription"]);
    // A plain medicine has no ingredients to look at.
    expect(document.querySelector("[data-scan-table]")).toBeNull();
    // The rest is folded under one line.
    const also = document.querySelector("[data-scan-also]")!;
    expect(also.querySelector("summary")?.textContent).toMatch(/^Also read: Pharmacy, Refills left, Form, /);
    expect((also as HTMLDetailsElement).open).toBe(false);
    // None of the label's printed lines are shown: they hold the patient's name.
    expect(document.querySelector("[data-scan-source]")).toBeNull();
    expect(await added(device, before)).toEqual([]);

    // A value is fixed with a tap, where it stands.
    await userEvent.click(await found(() => value("strength")));
    const box = await found(() =>
      document.querySelector<HTMLInputElement>('[data-scan-row-field="strength"] input'),
    );
    // Only the row the value in hand was read from shows, never the patient's; it follows the box in hand.
    const printed = () => document.querySelector("[data-scan-source]")?.textContent ?? "";
    await expect.poll(printed).toContain("LISINOPRIL 10 MG TABLET");
    expect(printed()).not.toContain("SAMPLEWOOD");
    const quantity = document.querySelector<HTMLElement>('[data-scan-box="quantity"]')!;
    quantity.focus();
    await expect.poll(printed).toContain("QTY: 30");
    expect(printed()).not.toContain("LISINOPRIL");
    box.focus();
    await userEvent.fill(box, "20 mg");
    await expect.poll(printed).toContain("LISINOPRIL 10 MG TABLET");
    // At another strength it is no refill of the one here: a second is added once that is said.
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector<HTMLElement>("[data-scan-done]"))),
    );
    await userEvent.click(
      await found(() =>
        document.querySelector<HTMLElement>('[data-scan-ask="newStrength"] [data-scan-answer=""]'),
      ),
    );
    await expect.poll(() => document.querySelector("[data-scan-refill]")).toBeNull();
    expect(document.querySelector("[data-scan-here-line]")?.getAttribute("data-scan-here-line")).toBe(
      "other",
    );
    // Now there is a pharmacy to link, which an Update had no question for. Left open, it holds nothing.
    expect(document.querySelector('[data-scan-ask="pharmacy"]')).not.toBeNull();
    await userEvent.click(inCheck("Add medication"));
    await waitUntil(() => !document.querySelector("[data-scan-more]"), "the check closed");

    const [row] = await added(device, before);
    expect(row).toMatchObject({
      strength: "20 mg",
      form: "tablet",
      // Nobody was shown them, so nobody said they are right.
      directions: null,
      refills_left: 2,
      last_filled_on: "2026-12-04",
      pharmacy_id: null,
    });
    expect(JSON.parse(String(row?.schedule))).toEqual({ type: "unknown" });
    // What nobody answered is said with what was added.
    await expect.element(page.getByText(/ · Pharmacy not linked$/).first()).toBeVisible();
    // The one action, with its Undo, which takes it back.
    await userEvent.click(page.getByRole("button", { name: "Undo" }));
    await expect.poll(() => added(device, before)).toEqual([]);
  });

  test.each([
    ["the list", LIST, ""],
    ["Schedule, which has no row for it", SCHEDULE, ""],
    ["a searched list that hides it", LIST, "?q=metformin"],
    ["a filtered list that hides it", LIST, "?status=discontinued"],
  ])(
    "added from its check over %s, it stands in the list with its schedule to set; a tap sets it and ends the Add's Undo",
    async (_, tab, search) => {
      const device = await open({ url: `${tab}/new${search}`, state: null });
      const before = await saved(device, "Lisinopril");
      await check();
      await userEvent.click(inCheck("Add as a new one"));
      await userEvent.click(inCheck("Add medication"));
      await expect.poll(() => device.location()).toBe(LIST);
      const [row] = await added(device, before);
      const inRow = (what: string) =>
        document.querySelector<HTMLElement>(`main li[data-medication-id="${String(row?.id)}"] ${what}`);
      await found(() => inRow("[data-schedule-strip]"));
      expect(document.querySelectorAll("[data-schedule-strip]")).toHaveLength(1);
      expect(JSON.parse(String(row?.schedule))).toEqual({ type: "unknown" });
      const undo = () => page.getByRole("button", { name: "Undo" }).query();
      await expect.poll(undo).not.toBeNull();
      await userEvent.click(await found(() => inRow('[data-pill="morning"]')));
      await expect.poll(() => inRow("[data-medication-summary]")?.textContent).toContain("Morning");
      await expect.poll(undo).toBeNull();
      expect(await added(device, before)).toHaveLength(1);
    },
  );

  test("a refill's label of a medication here updates its fill and nothing else, with Undo, and adds no second", async () => {
    const device = await open();
    const before = await saved(device, "Lisinopril");
    const fill = async () => {
      const [row] = (await saved(device, "Lisinopril")).filter((one) => !one.deleted_at);
      return (
        row && {
          id: row.id,
          strength: row.strength,
          directions: row.directions,
          refills: row.refills_left,
          filled: row.last_filled_on,
          rx: row.rx_number,
        }
      );
    };
    const was = await fill();
    await check();
    const changes = () =>
      [...document.querySelectorAll("[data-scan-change]")].map((one) => one.getAttribute("data-scan-change"));
    // Only the fill's facts, and only those the label says anew.
    await expect.poll(changes).toEqual(expect.arrayContaining(["refillsLeft", "lastFilledOn", "rxNumber"]));
    expect(changes().every((key) => (REFILL_FIELDS as readonly (string | null)[]).includes(key))).toBe(true);
    // The foot is Cancel and the one primary; adding a second stays, at the end of the fields.
    expect(document.querySelector("[data-scan-add-new]")).not.toBeNull();
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector<HTMLElement>("[data-scan-update]"))),
    );
    await waitUntil(() => !document.querySelector("[data-scan-more]"), "the check closed");
    expect(await added(device, before)).toEqual([]);
    const [row] = (await saved(device, "Lisinopril")).filter((one) => !one.deleted_at);
    expect(row).toMatchObject({
      id: was?.id,
      strength: was?.strength,
      directions: was?.directions,
      refills_left: 2,
      last_filled_on: "2026-12-04",
    });
    // The edit's Undo puts the fill back as it was.
    await userEvent.click(page.getByRole("button", { name: "Undo" }));
    await expect.poll(fill).toEqual(was);
  });

  test("a bottle at a new strength asks before anything: yes updates the one here, and Undo puts its strength and fill back", async () => {
    const device = await open();
    const before = await saved(device, "Lisinopril");
    const now = async () =>
      (await saved(device, "Lisinopril"))
        .filter((one) => !one.deleted_at)
        .map(({ id, strength, ingredients, directions, schedule, refills_left, rx_number }) => ({
          id,
          strength,
          lines: (JSON.parse(String(ingredients)) as { lines: unknown }).lines,
          directions,
          schedule,
          refills_left,
          rx_number,
        }));
    const was = await now();
    const { lines } = withLines("A", "DR. MIRA LARK");
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    await turnLabel(9, {
      lines: lines.map((line) => ({ ...line, text: line.text.replace("10 MG", "20 MG") })),
    });
    await userEvent.click(page.getByRole("button", { name: "Done" }));
    const ask = await found(() => document.querySelector<HTMLElement>('[data-scan-ask="newStrength"]'));
    expect(ask.textContent).toMatch(/10\smg →\s20\smg/);
    // Nothing is written, nor added, before it is answered.
    expect(document.querySelector("[data-scan-refill], [data-scan-update]")).toBeNull();
    await userEvent.click(
      await found(() => ask.querySelector<HTMLElement>(`[data-scan-answer="${String(was[0]!.id)}"]`)),
    );
    await expect
      .poll(() => document.querySelector('[data-scan-change="strength"]')?.textContent)
      .toMatch(/10\smg →\s20\smg/);
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector<HTMLElement>("[data-scan-update]"))),
    );
    await waitUntil(() => !document.querySelector("[data-scan-more]"), "the check closed");
    expect(await added(device, before)).toEqual([]);
    const { directions, schedule } = was[0]!;
    await expect
      .poll(async () => (await now())[0])
      .toMatchObject({ id: was[0]!.id, strength: "20 mg", directions, schedule, refills_left: 2 });
    await userEvent.click(page.getByRole("button", { name: "Undo" }));
    await expect.poll(now).toEqual(was);
  });

  describe("Add as a new one beside a refill's match", () => {
    /** Who the newest Lisinopril is linked to, by name. */
    const links = async (
      device: Awaited<ReturnType<typeof open>>,
      before: readonly Record<string, unknown>[],
    ) => {
      const [row] = await added(device, before);
      const [names] = await device.query<{ doctor: string | null; shop: string | null }>(
        "SELECT (SELECT name FROM provider WHERE id = ?) AS doctor, (SELECT name FROM provider WHERE id = ?) AS shop",
        [row?.prescriber_id ?? "", row?.pharmacy_id ?? ""],
      );
      return row && [names?.doctor, names?.shop];
    };
    const checkOf = async (shown: Pick<FixtureLabel, "lines">) => {
      await userEvent.click(scanButton());
      await expect.poll(() => capture.running).toBe(true);
      await turnLabel(9, shown);
      await userEvent.click(page.getByRole("button", { name: "Done" }));
      await found(() => document.querySelector("[data-scan-more]"));
    };

    test("asks who prescribed it and which pharmacy first, and saves what is answered, with the nought of a label that says no refills are left", async () => {
      const device = await open();
      const before = await saved(device, "Lisinopril");
      await checkOf({
        lines: withLines("A", "DR. NOA PLACEHOLDER").lines.map((line) => ({
          ...line,
          text: line.text.replace(/REFILLS?:? *2/i, "REFILLS: 0"),
        })),
      });
      expect(value("refillsLeft")?.textContent).toBe("Refills left0");
      await userEvent.click(inCheck("Add as a new one"));
      const ask = await found(() => document.querySelector('[data-scan-ask="prescriber"]'));
      expect(ask.contains(document.activeElement)).toBe(true);
      expect(document.querySelector("[data-scan-update]")).toBeNull();
      expect(await added(device, before)).toEqual([]);
      await userEvent.click(
        await found(() =>
          document.querySelector<HTMLElement>('[data-scan-ask="prescriber"] [data-scan-answer=""]'),
        ),
      );
      // The pharmacy is asked too, and left open it holds nothing.
      expect(document.querySelector('[data-scan-ask="pharmacy"]')).not.toBeNull();
      await userEvent.click(inCheck("Add medication"));
      await expect.poll(() => links(device, before)).toEqual(["Dr. Noa Placeholder", null]);
      expect((await added(device, before))[0]).toMatchObject({ refills_left: 0 });
      await userEvent.click(page.getByRole("button", { name: "Undo" }));
      await expect.poll(() => added(device, before)).toEqual([]);
    });

    test("with both in Contacts, one tap saves it and links both", async () => {
      const MAPLE = "Maple Example Pharmacy";
      const device = await open({ fixtures: [world(), fx.provider({ name: MAPLE, type: "pharmacy" })] });
      const before = await saved(device, "Lisinopril");
      await checkOf(withLines("A", "DR. MIRA LARK"));
      await userEvent.click(inCheck("Add as a new one"));
      await expect.poll(() => links(device, before)).toEqual(["Dr. Mira Lark", MAPLE]);
      expect(document.querySelector("[data-scan-more]")).toBeNull();
    });
  });

  test("a refill's Update is refused when the medication was renamed since the check showed it, or its fill changed; Cancel then adds nothing and leaves the form as it was", async () => {
    const device = await open();
    const before = await saved(device, "Lisinopril");
    await check();
    await found(() => document.querySelector("[data-scan-change]"));
    const [here] = (await saved(device, "Lisinopril")).filter((one) => !one.deleted_at);
    /** Someone else's save, after the check showed the old values. */
    const elsewhere = async (patch: Parameters<typeof updateMedication>[2]) =>
      expect((await updateMedication(device.db, String(here?.id), patch)).ok).toBe(true);
    /** Update pressed: the press takes away what an earlier one was told. */
    const refused = async () => {
      await userEvent.click(
        page.elementLocator(await found(() => document.querySelector<HTMLElement>("[data-scan-update]"))),
      );
      await expect
        .poll(() => [...document.querySelectorAll('[role="alert"]')].some((one) => one.textContent))
        .toBe(true);
    };
    // Under another name it may be another medicine now.
    await elsewhere({ name: "Losartan" });
    await refused();
    const [renamed] = (await saved(device, "Losartan")).filter((one) => !one.deleted_at);
    expect(renamed).toMatchObject({ refills_left: here?.refills_left, last_filled_on: here?.last_filled_on });
    // Its own name again, so only the fill is another.
    await elsewhere({ name: "Lisinopril" });
    await elsewhere({ refillsLeft: 9 });
    await refused();
    const [row] = (await saved(device, "Lisinopril")).filter((one) => !one.deleted_at);
    expect(row).toMatchObject({ refills_left: 9, last_filled_on: here?.last_filled_on });
    await userEvent.click(inCheck("Cancel"));
    await waitUntil(() => !document.querySelector("[data-scan-more]"), "the check closed");
    expect(field("name")?.value).toBe("");
    expect(await added(device, before)).toEqual([]);
  });

  test("a scan that finds no prescriber stops at its limit and says it read all it can, with Done its one primary; its check warns of the allergy to it until its name says another", async () => {
    await open({ fixtures: [world(), allergy({ substance: "Lisinopril", severity: "severe" })] });
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    let at = 0;
    // Label A names no prescriber.
    await expect.poll(() => (capture.turn(label("A"), at++), scanCue())).toBe("ready");
    expect([capture.buzzes, capture.held]).toEqual([1, true]);
    const primary = [...document.querySelectorAll<HTMLElement>("[data-scan-screen] .btn-primary")].filter(
      (one) => one.checkVisibility({ visibilityProperty: true }),
    );
    expect(primary.map((one) => one.textContent)).toEqual(["Done"]);
    // Only the name and strength are ticked; what it can't be sure of stands with no tick, and no "?" either.
    const marked = (as: string) => document.querySelectorAll(`[data-scan-field="${as}"]`).length;
    expect([marked("read"), marked("plain")]).toEqual([2, 5]);
    expect(
      [...document.querySelectorAll("[data-scan-field]")].some((one) => /Directions/.test(one.textContent)),
    ).toBe(false);

    await userEvent.click(page.getByRole("button", { name: "Done" }));
    await found(() => document.querySelector("[data-scan-more]"));
    const warning = () => document.querySelector("[data-scan-warning]")?.textContent;
    await expect.poll(warning).toContain("Lisinopril (severe)");
    await userEvent.click(await found(() => value("name")));
    const box = await found(() =>
      document.querySelector<HTMLInputElement>("[data-scan-review] [data-scan-row] input[maxlength]"),
    );
    await userEvent.fill(box, "Metformin");
    await userEvent.keyboard("{Enter}");
    await expect.poll(warning).toBe("");
    // It warns and blocks nothing.
    await expect.element(inCheck("Add medication")).toBeEnabled();
  });

  test("a scan that has read nothing by its limit says so, with nothing to be done with, and Keep scanning reads on", async () => {
    onTestFinished(clearFlagOverrides);
    // Where the scan tells labels from lists it stops for none until one is known.
    setFlagOverride("listScan", false);
    await open();
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    let at = 0;
    const plain = { lines: [{ text: "KEEP OUT OF REACH" }, { text: "OF CHILDREN AT ALL TIMES" }] };
    await expect.poll(() => (capture.turn(plain, at++), scanCue())).toBe("none");
    expect(document.querySelector("[data-scan-start-over]")).toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Keep scanning" }));
    await turnLabel(8, label("A"));
  });

  /** The check's table of ingredients, unfolded: what each of its lines says. */
  const tableLines = async () => {
    await userEvent.click(await found(() => document.querySelector<HTMLElement>("[data-scan-table-fold]")));
    await found(() => document.querySelector("[data-scan-table] [data-ingredient]"));
    return [...document.querySelectorAll("[data-scan-table] [data-ingredient]")].map((line) =>
      line.textContent?.replace(/\s+/g, " ").trim(),
    );
  };

  test("a box with several active ingredients is saved as one medicine, a line for each, under the name on its front", async () => {
    const clock = scanClock();
    const device = await open();
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    const rows = [
      "Drug Facts",
      "Active ingredients (in each tablet)",
      "Aspirin 500 mg",
      "Caffeine 65 mg",
      "Uses",
      "relieves made-up symptoms",
    ];
    const box = { lines: rows.map((text) => ({ text })) };
    const front = {
      lines: ["Example Head", "Relief", "made up"].map((text, i) => ({ text, height: i < 2 ? 15 : 6 })),
    };
    // The person turns it from its front to its panel.
    clock.eachRead((read) => void capture.turn(read < 10 ? front : box, read));
    await expect.poll(scanCue).toBe("enough");
    await userEvent.click(page.getByRole("button", { name: "Done" }));
    await found(() => document.querySelector("[data-scan-more]"));
    expect(value("name")?.textContent).toBe("Example Head Relief");
    expect(await tableLines()).toEqual(["Aspirin 500 mg", "Caffeine 65 mg"]);
    await userEvent.click(inCheck("Add medication"));
    await expect.poll(async () => (await saved(device, "Example Head Relief")).length).toBe(1);
    const [row] = await saved(device, "Example Head Relief");
    expect(row).toMatchObject({ type: "otc" });
    const kept = JSON.parse(String(row?.ingredients)) as unknown;
    expect(kept).toEqual({
      lines: [
        { name: "Aspirin", strength: "500 mg" },
        { name: "Caffeine", strength: "65 mg" },
      ],
    });
  });

  test("one photo of a facts panel fills a line for each ingredient and the serving, and asks for the name", async () => {
    const device = await open();
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    await choosePhoto("Supplement Facts", "Serving Size 2 capsules", "Zinc 11 mg", "Iron 18 mg");
    await userEvent.click(await found(() => page.getByRole("button", { name: "Done" }).query()));
    await found(() => document.querySelector('[data-scan-ask="name"]'));
    // Only the name is a question: nobody can say a supplement's strength as one.
    expect(document.querySelectorAll("[data-scan-ask]").length).toBe(1);
    await userEvent.click(
      page.getByRole("button", { name: `Iron, Zinc ${textOf(scanText)("check.byIngredients")}` }),
    );
    await found(() => document.querySelector('[data-scan-answered="name"]'));
    // What is in it stands in its table.
    expect(await tableLines()).toEqual(["Iron 18 mg", "Zinc 11 mg"]);
    // A strength typed there would take the lines' own away.
    expect(document.querySelector('[data-scan-row-field="strength"]')).toBeNull();
    await userEvent.click(inCheck("Add medication"));
    await expect.poll(async () => (await saved(device, "Iron, Zinc")).length).toBe(1);
    const [row] = await saved(device, "Iron, Zinc");
    expect(row).toMatchObject({ type: "supplement" });
    expect(JSON.parse(String(row?.ingredients))).toEqual({
      per: "2 capsules",
      lines: [
        { name: "Iron", strength: "18 mg" },
        { name: "Zinc", strength: "11 mg" },
      ],
    });
  });

  test("a photo of a long panel says how many ingredients it read, and is saved only with the name it is given", async () => {
    const device = await open();
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    const rows = [
      "Zinc 11 mg",
      "Iron 18 mg",
      "Biotin 30 mcg",
      "Copper 2 mg",
      "Iodine 150 mcg",
      "Selenium 55 mcg",
    ];
    await choosePhoto("Supplement Facts", ...rows);
    await userEvent.click(await found(() => page.getByRole("button", { name: "Done" }).query()));
    const ask = await found(() => document.querySelector<HTMLElement>('[data-scan-ask="name"]'));
    expect(ask.querySelector("[data-scan-strip]")?.textContent).toContain(
      textOf(scanText)("check.noNameRead", { count: 6 }),
    );
    const save = () => document.querySelector<HTMLElement>("[data-scan-save]");
    await userEvent.click(await found(save));
    expect(document.querySelector('[data-scan-ask="name"]')).not.toBeNull();
    await userEvent.fill(await found(() => ask.querySelector("input")), "Example Daily");
    await userEvent.keyboard("{Enter}");
    await waitUntil(() => !document.querySelector('[data-scan-ask="name"]'), "the name to be answered");
    await userEvent.click(await found(save));
    await expect.poll(async () => (await saved(device, "Example Daily")).length).toBe(1);
    const [row] = await saved(device, "Example Daily");
    expect((JSON.parse(String(row?.ingredients)) as { lines: unknown[] }).lines).toHaveLength(6);
  });

  test.each([
    { camera: "the scanner's own", own: true },
    { camera: "the phone's, where the scanner gives no photo", own: false },
  ])(
    "a panel too much to scan asks for a photo by $camera, and it leads to a check of the two together",
    async ({ own }) => {
      const device = await open();
      await userEvent.click(scanButton());
      await expect.poll(() => capture.running).toBe(true);
      const front = {
        lines: ["Example", "Daily", "made up"].map((text, i) => ({ text, height: i < 2 ? 15 : 6 })),
      };
      const sure = ["Zinc 11 mg", "Iron 18 mg", "Biotin 30 mcg", "Iodine 150 mcg", "Selenium 55 mcg"];
      // Of the last row the camera makes out that there is an amount, and not which.
      const panel = { lines: ["Supplement Facts", ...sure, "Manganese ,3 mg"].map((text) => ({ text })) };
      const ways = () => document.querySelector<HTMLElement>("[data-scan-ways]")?.dataset.scanWays;
      clock.eachRead((read) => void capture.turn(read < 10 ? front : panel, read));
      await expect.poll(scanCue).toBe("photo");
      await expect.poll(ways).toBe("cancel,skipPhoto,photo");
      expect(document.querySelector("[data-scan-outline]")?.getAttribute("data-scan-outline")).toBe("page");
      // The turn's time is up: it asks still, and the camera runs on for the photo to be lined up.
      await clock.passes(12_000);
      await expect.poll(ways).toBe("cancel,skipPhoto,photo");
      expect(document.querySelector("[data-scan-resting]")).toBeNull();

      // The photo reads one amount otherwise than the scan did, and a row the scan never saw.
      const rows = ["Supplement Facts", "Zinc 1.1 mg", ...sure.slice(1), "Copper 2 mg", "Manganese 2.3 mg"];
      if (own) {
        capture.still = { ...inPlace({ lines: rows.map((text) => ({ text })) }), pages: 1, pagesRead: 1 };
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 40;
        canvas.getContext("2d")!.fillRect(0, 0, 40, 40);
        capture.photo = canvas.toDataURL("image/jpeg").split(",")[1]!;
        await userEvent.click(page.getByRole("button", { name: "Take Photo" }));
      } else await choosePhoto(...rows);
      // Straight to the check: the scan's name, the photo's amounts, and the one they read differently asked.
      const ask = await found(() => document.querySelector('[data-scan-ask^="amount-"]'));
      expect(value("name")?.textContent).toBe("Example Daily");
      const answers = () => [...ask.querySelectorAll<HTMLElement>("[data-scan-answer]")];
      expect(answers().map((one) => one.dataset.scanAnswer)).toEqual(["1.1 mg", "11 mg"]);
      await userEvent.click(await found(() => answers()[1]));
      await userEvent.click(inCheck("Add medication"));
      await expect.poll(async () => (await saved(device, "Example Daily")).length).toBe(1);
      const [row] = await saved(device, "Example Daily");
      const { lines } = JSON.parse(String(row?.ingredients)) as {
        lines: { name: string; strength: string }[];
      };
      expect(Object.fromEntries(lines.map(({ name, strength }) => [name, strength]))).toMatchObject({
        Copper: "2 mg",
        Manganese: "2.3 mg",
        Zinc: "11 mg",
      });
    },
  );

  /** Of the last row the camera makes out that there is an amount, and not which. */
  const LONG = [
    "Supplement Facts",
    "Zinc 11 mg",
    "Iron 18 mg",
    "Biotin 30 mcg",
    "Iodine 150 mcg",
    "Selenium 55 mcg",
    "Manganese ,3 mg",
  ];
  /** A box whose panel is too long for the moving camera, shown by its panel first (B-5419). */
  const longPanel = async (shown?: readonly string[]) => {
    const device = await open();
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    const front = {
      lines: ["Example", "Daily", "made up"].map((text, i) => ({ text, height: i < 2 ? 15 : 6 })),
    };
    const panel = {
      lines: (shown ?? LONG).map((text) => ({ text })),
    };
    let side = panel;
    clock.eachRead((read) => void capture.turn(side, read));
    await expect.poll(scanCue).toBe("photo");
    /** The running camera's own photo, of these rows. */
    const shoot = async (...rows: string[]) => {
      capture.still = { ...inPlace({ lines: rows.map((text) => ({ text })) }), pages: 1, pagesRead: 1 };
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 40;
      canvas.getContext("2d")!.fillRect(0, 0, 40, 40);
      capture.photo = canvas.toDataURL("image/jpeg").split(",")[1]!;
      await userEvent.click(page.getByRole("button", { name: "Take Photo" }));
    };
    const whole = [...LONG.slice(0, -1), "Manganese 2.3 mg"];
    return { device, shoot, whole, turnToFront: () => void (side = front) };
  };
  /** The row's one filled button, and the ingredients' names where a box's own belongs. */
  const filled = () =>
    document.querySelector("[data-scan-screen] [data-scan-primary]")?.getAttribute("data-scan-way");
  const namedByIngredients = () =>
    /Biotin/.test(document.querySelector("[data-scan-fields]")?.textContent ?? "");
  const isResting = () => !!document.querySelector("[data-scan-resting]");
  const inReview = () => !!document.querySelector("[data-scan-review]");

  test("a long panel shown first: the photo is waited for, a front shown meanwhile names it, and no front is asked for", async () => {
    const { shoot, whole, turnToFront } = await longPanel();
    // Past the limit of a turn: it neither ends nor asks for something else.
    await clock.passes(10_000);
    expect([scanCue(), isResting()]).toEqual(["photo", false]);
    expect([filled(), namedByIngredients()]).toEqual(["photo", false]);
    turnToFront();
    await clock.passes(10_000);
    expect([scanCue(), isResting()]).toEqual(["photo", false]);

    // A photo with no words is said, and the same step waits on.
    await shoot();
    await expect.poll(() => document.querySelector('[role="alert"]')?.textContent).toBeTruthy();
    expect([scanCue(), inReview()]).toEqual(["photo", false]);

    await shoot(...whole);
    await expect.poll(inReview).toBe(true);
    expect(value("name")?.textContent).toBe("Example Daily");
    expect(await tableLines()).toContain("Manganese 2.3 mg");
  });

  test("a photo with fewer rows than the camera read is asked for again there, and the next one stands", async () => {
    const { shoot, whole } = await longPanel();
    const band = () => document.querySelector("[data-scan-band] [aria-live]")?.textContent;
    await shoot(...whole.slice(0, 3));
    await expect.poll(band).toMatch(/missed some rows/);
    expect([scanCue(), inReview()]).toEqual(["photo", false]);
    await shoot(...whole.slice(0, 3));
    await expect.poll(scanCue).toBe("front");
  });

  test.each([
    ["no row of", ["Supplement Facts", "Zlnk l1 rng", "lr0n l8 rng"]],
    // Its rows are no name of the box: the front is asked for all the same.
    ["no heading of", ["Zlnk 11 mg 100%", "lr0n 18 mg 100%", "B1otln 30 mcg 100%", "lod1ne 150 mcg 100%"]],
  ])("a panel the camera reads %s gets the same steps, and its photo gives the rows", async (_, rows) => {
    const { shoot, whole, turnToFront } = await longPanel(rows);
    await clock.passes(10_000);
    expect([scanCue(), isResting()]).toEqual(["photo", false]);
    turnToFront();
    await clock.passes(5_000);
    await shoot(...whole);
    await expect.poll(inReview).toBe(true);
    expect(value("name")?.textContent).toBe("Example Daily");
    expect(await tableLines()).toContain("Manganese 2.3 mg");
  });

  test("a long panel photographed before its front: the check waits for the front, and has both", async () => {
    const { shoot, whole, turnToFront } = await longPanel();
    await shoot(...whole);
    await expect.poll(scanCue).toBe("front");
    await clock.passes(10_000);
    expect([scanCue(), isResting(), inReview()]).toEqual(["front", false, false]);
    expect([filled(), namedByIngredients()]).toEqual([undefined, false]);
    turnToFront();
    await expect.poll(scanCue).toBe("enough");
    expect(filled()).toBe("done");
    await userEvent.click(page.getByRole("button", { name: "Done" }));
    expect(await tableLines()).toContain("Manganese 2.3 mg");
    expect(value("name")?.textContent).toBe("Example Daily");
  });

  test("a photo of a long panel's front gives its name, and the panel is asked for next", async () => {
    const { shoot, whole } = await longPanel();
    await shoot("Metformin", "500 mg tablets");
    const shown = () => document.querySelector("[data-scan-fields]")?.textContent ?? "";
    await expect.poll(shown).toContain("Metformin");
    expect(namedByIngredients()).toBe(false);
    // The front again is no answer to the panel's turn: it says so, and waits on.
    await shoot("Metformin", "500 mg tablets");
    await expect.poll(() => document.querySelector('[role="alert"]')?.textContent).toBeTruthy();
    expect(scanCue()).toBe("photo");
    await shoot(...whole);
    await expect.poll(inReview).toBe(true);
    expect(value("name")?.textContent).toBe("Metformin");
  });

  test("a whole panel held still is photographed with no tap, once: a poor photo leaves the button", async () => {
    // The last line comes and goes, as the hand moves.
    const { whole } = await longPanel([...LONG, "Other ingredients: rice flour", "made-up words"]);
    /** What the camera's own photo will show. */
    const next = (...rows: readonly string[]) => {
      capture.still = { ...inPlace({ lines: rows.map((text) => ({ text })) }), pages: 1, pagesRead: 1 };
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 40;
      canvas.getContext("2d")!.fillRect(0, 0, 40, 40);
      capture.photo = canvas.toDataURL("image/jpeg").split(",")[1]!;
    };
    next(...whole.slice(0, 3));
    await clock.passes(4_000);
    await expect.poll(() => capture.photos).toBe(1);
    const band = () => document.querySelector("[data-scan-band] [aria-live]")?.textContent;
    await expect.poll(band).toMatch(/missed some rows/);
    await clock.passes(6_000);
    expect([capture.photos, scanCue()]).toEqual([1, "photo"]);
    next(...whole);
    await userEvent.click(page.getByRole("button", { name: "Take Photo" }));
    await expect.poll(scanCue).toBe("front");
  });

  test("a panel whose photo the camera fails by itself asks for no other: the button is the way", async () => {
    await longPanel([...LONG, "Other ingredients: rice flour", "made-up words"]);
    capture.photoFails = true;
    await clock.passes(4_000);
    await expect.poll(() => capture.photos).toBe(1);
    await clock.passes(10_000);
    expect([capture.photos, scanCue(), filled()]).toEqual([1, "photo", "photo"]);
  });

  /** A simple box shown by its panel, which the camera reads whole (B-5789). */
  const simplePanel = async (rows: readonly string[]) => {
    await open();
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    const sideOf = (...texts: string[]) => ({
      lines: texts.map((text, i) => ({ text, height: i < 2 ? 15 : 6 })),
    });
    let side: Parameters<typeof capture.turn>[0] = { lines: rows.map((text) => ({ text })) };
    clock.eachRead((read) => void capture.turn(side, read));
    await expect.poll(scanCue).toBe("front");
    return { show: (...texts: string[]) => void (side = sideOf(...texts)) };
  };
  const DRUG = [
    "Drug Facts",
    "Active ingredient (in each tablet)",
    "Aspirin 500 mg",
    "Uses",
    "made-up symptoms",
  ];

  test.each([
    ["Drug Facts", DRUG],
    ["Supplement Facts", ["Supplement Facts", "Serving Size 1 capsule", "Zinc 11 mg", "Iron 18 mg"]],
  ])(
    "a simple %s box read live asks for its front alone, shows no field such a box never prints, and is called by its front",
    async (heading, rows) => {
      const { show } = await simplePanel(rows);
      expect(document.querySelector("[data-scan-band] [aria-live]")?.textContent).toContain(heading);
      // No ingredient stands where its name belongs.
      const fields = document.querySelector("[data-scan-fields]")?.textContent;
      expect(fields).not.toMatch(/Aspirin|Zinc/);
      expect(fields).not.toMatch(/Refills|Rx|Prescriber|Pharmacy|filled/);
      // What its front may still say is waited for, however many ingredients it has.
      expect(fields).toContain("Quantity");
      // Two ingredients' amounts are no one strength.
      expect(/Strength/.test(fields ?? "")).toBe(rows === DRUG);
      await clock.passes(12_000);
      expect([scanCue(), isResting(), filled()]).toEqual(["front", false, undefined]);
      show("Example", "Daily", "made up");
      await expect.poll(scanCue).toBe("enough");
      expect(capture.photos).toBe(0);
      await userEvent.click(page.getByRole("button", { name: "Done" }));
      await expect.poll(() => value("name")?.textContent).toBe("Example Daily");
    },
  );

  test("a simple box scanned front first drops the fields it never prints once its panel is seen", async () => {
    await open();
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    let side = { lines: [{ text: "Aspirin" }, { text: "500 mg tablets" }] };
    clock.eachRead((read) => void capture.turn(side, read));
    const fields = () => document.querySelector("[data-scan-fields]")?.textContent ?? "";
    await expect.poll(fields).toContain("Aspirin");
    expect(fields()).toContain("Refills left");
    // Long enough for its name to be known: no step asks for the front, and the panel ends the scan.
    await clock.passes(400);
    side = { lines: DRUG.map((text) => ({ text })) };
    await clock.passes(2_000);
    await expect.poll(scanCue).toBe("enough");
    expect(fields()).not.toMatch(/Refills|Rx|Prescriber|Pharmacy|filled|Ingredients/);
    expect(fields()).toContain("500 mg");
  });

  test("a simple box whose front says no name ends on its own, called by its ingredient", async () => {
    const { show } = await simplePanel(DRUG);
    show("made up words of a sentence that is no name of a box");
    await clock.passes(6_000);
    await expect.poll(scanCue).toBe("enough");
    await userEvent.click(page.getByRole("button", { name: "Done" }));
    await expect.poll(() => value("name")?.textContent).toBe("Aspirin");
  });

  test("a simple box turned slowly to a front with no name has its whole time in view", async () => {
    const { show } = await simplePanel(DRUG);
    const words = "made up words of a sentence that is no name of a box";
    show(words);
    await clock.passes(2_000);
    show();
    await clock.passes(10_000);
    show(words);
    await clock.passes(1_000);
    expect(scanCue()).toBe("front");
    await clock.passes(4_000);
    await expect.poll(scanCue).toBe("enough");
  });

  test("Retake photo on the check puts the new photo's rows in, and keeps what was typed", async () => {
    const { shoot, whole, turnToFront } = await longPanel();
    await shoot(...whole);
    await expect.poll(scanCue).toBe("front");
    turnToFront();
    await expect.poll(scanCue).toBe("enough");
    await userEvent.click(page.getByRole("button", { name: "Done" }));
    expect(await tableLines()).toContain("Manganese 2.3 mg");
    await userEvent.click(await found(() => document.querySelector<HTMLElement>("[data-scan-retake]")));
    await expect.poll(scanCue).toBe("photo");
    // The check waits under the picture, unseen.
    const check = await found(() => document.querySelector("[data-scan-review]"));
    await expect.poll(() => getComputedStyle(check).opacity).toBe("0");
    await shoot(...whole.map((row) => row.replace("Iron 18 mg", "Iron 19 mg")), "Copper 2 mg");
    await expect.poll(() => document.querySelector("[data-scan-screen]")).toBeNull();
    const now = await tableLines();
    expect(now).toContain("Iron 19 mg");
    expect(now).toContain("Copper 2 mg");
    expect(value("name")?.textContent).toBe("Example Daily");
  });

  test("Skip photo leaves a long panel's step, and keeps what was read, a camera the phone took away between", async () => {
    await longPanel();
    // Nothing is in view as it comes back: only what was kept says the step.
    clock.eachRead(() => false);
    await expect.poll(capture.hearsApp).toBe(true);
    capture.leave();
    await expect.poll(scanCue).not.toBe("photo");
    capture.back();
    await expect.poll(scanCue).toBe("photo");
    await userEvent.click(page.getByRole("button", { name: "Skip photo" }));
    expect(await tableLines()).toContain("Zinc 11 mg");
  });

  test("a photo asked for that gives no words loses nothing: Skip photo checks what the scan had, and the form marks what it doubts", async () => {
    await open();
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    const front = {
      lines: ["Example", "Daily", "made up"].map((text, i) => ({ text, height: i < 2 ? 15 : 6 })),
    };
    const sure = ["Zinc 11 mg", "Iron 18 mg", "Biotin 30 mcg", "Iodine 150 mcg", "Selenium 55 mcg"];
    const panel = { lines: ["Supplement Facts", ...sure, "Manganese ,3 mg"].map((text) => ({ text })) };
    const ways = () => document.querySelector<HTMLElement>("[data-scan-ways]")?.dataset.scanWays;
    clock.eachRead((read) => void capture.turn(read < 10 ? front : panel, read));
    await expect.poll(scanCue).toBe("photo");

    await choosePhoto();
    await expect.poll(() => document.querySelector('[role="alert"]')?.textContent).toBeTruthy();
    // Another photo is still the first way on, with Skip photo beside it.
    await expect.poll(ways).toBe("cancel,skipPhoto,photo");
    await userEvent.click(page.getByRole("button", { name: "Skip photo" }));
    await tableLines();
    expect(value("name")?.textContent).toBe("Example Daily");

    // On to the form with the amount still unanswered: its line there is marked, until it is mended.
    await userEvent.click(await found(() => inCheck("Directions and schedule").query()));
    await found(FORM);
    const line = (name: string) =>
      [...FORM()!.querySelectorAll<HTMLElement>("[data-ingredient]")].find((one) =>
        one.textContent?.includes(name),
      );
    const looks = () => [...FORM()!.querySelectorAll("[data-ingredient-look]")];
    await expect.poll(() => looks().length).toBe(1);
    expect(looks()[0]?.textContent).toContain("Manganese");
    expect(document.querySelector('[data-scan-look-field="strength"]')).not.toBeNull();
    await userEvent.click(await found(() => line("Manganese")?.querySelector("button")));
    await userEvent.click(await found(() => FORM()?.querySelector('[data-ingredient-change="strength"]')));
    await userEvent.fill(
      await found(() => FORM()?.querySelector('input[name="ingredientStrength"]:not([type="hidden"])')),
      "2.3 mg",
    );
    await userEvent.click(await found(() => FORM()?.querySelector("[data-ingredient-done]")));
    await expect.poll(() => looks().length).toBe(0);
    expect(document.querySelector('[data-scan-look-field="strength"]')).toBeNull();
  });

  test("a photo asked for that reads as a list opens as one, and Read as a label is the box as it was scanned", async () => {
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
    const list = MEDICATION_PAGES.find((one) => one.id === "TablePasted")!;
    await choosePhoto(...list.lines.map(({ text }) => text));
    await expect.poll(() => document.querySelector("[data-scan-review]")?.textContent).toContain("Warfarin");
    await userEvent.click(page.getByRole("button", { name: /^Read (as|it another way)/ }));
    await userEvent.click(page.getByRole("menuitemradio", { name: "Medicine label", exact: true }));
    await tableLines();
    expect(value("name")?.textContent).toBe("Example Daily");
  });

  test("an amount mended in a scanned box's table goes on to the form, with all that was read", async () => {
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
    await userEvent.click(page.getByRole("button", { name: "Done" }));
    await tableLines();
    const caffeine = () => document.querySelectorAll<HTMLElement>("[data-scan-table] [data-ingredient]")[1];
    await userEvent.click(await found(() => caffeine()?.querySelector("button")));
    await userEvent.click(await found(() => caffeine()?.querySelector("[data-scan-other]")));
    await userEvent.fill(await found(() => caffeine()?.querySelector("input")), "60 mg");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => caffeine()?.querySelector("input")).toBeNull();
    await userEvent.click(await found(() => inCheck("Directions and schedule").query()));
    await found(FORM);
    const boxes = (name: string) => [...FORM()!.querySelectorAll<HTMLInputElement>(`[name="${name}"]`)];
    await expect.poll(() => boxes("ingredientName").map((one) => one.value)).toEqual(["Aspirin", "Caffeine"]);
    expect(boxes("ingredientStrength").map((one) => one.value)).toEqual(["500 mg", "60 mg"]);
    expect(boxes("name").map((one) => one.value)).toEqual(["Example Head Relief"]);
    await expect.poll(() => FORM()?.querySelector<HTMLSelectElement>('[name="form"]')?.value).toBe("tablet");
  });

  test.each([
    { box: "one ingredient", rows: ["Zinc 11 mg"] },
    { box: "several", rows: ["Zinc 11 mg", "Iron 18 mg", "Biotin 30 mcg"] },
  ])("the scanner says as many fields read as it shows, of a box with $box", async ({ rows }) => {
    await open();
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    const front = {
      lines: ["Example", "Daily", "made up"].map((text, i) => ({ text, height: i < 2 ? 15 : 6 })),
    };
    const panel = {
      lines: ["Supplement Facts", "Serving Size 2 capsules", ...rows].map((text) => ({ text })),
    };
    clock.eachRead((read) => void capture.turn(read < 10 ? front : panel, read));
    await expect.poll(scanCue).toMatch(/enough|ready/);
    // The rows as drawn: of several ingredients, theirs is one of them.
    expect(fieldsRead()).toBeGreaterThan(1);
    expect(
      [...document.querySelectorAll('[role="status"]')].map((one) => one.textContent).join(" "),
    ).toContain(`${fieldsRead()} fields read`);
  });

  test("a supplement's lines and serving go on to the full form, and the next scan's take their place", async () => {
    await open();
    const typed = (name: string) =>
      [...document.querySelectorAll<HTMLInputElement>(`[name="${name}"]`)].map((one) => one.value);
    // Several rows of one table: a box, never taken for a list of medicines.
    const rows = ["Zinc 11 mg", "Iron 18 mg", "Biotin 30 mcg", "Magnesium 100 mg"];
    const table = {
      lines: ["Supplement Facts", "Serving Size 2 capsules", ...rows].map((text) => ({ text })),
    };
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    let at = 0;
    // Its front never shown: Skip leaves that step with what the panel gave.
    await expect.poll(() => (capture.turn(table, at++), scanCue())).toBe("front");
    await userEvent.click(page.getByRole("button", { name: "Skip", exact: true }));
    await userEvent.click(await found(() => inCheck("Directions and schedule").query()));
    await expect.poll(() => typed("ingredientName")).toEqual(["Biotin", "Iron", "Magnesium", "Zinc"]);
    expect(typed("ingredientStrength")).toEqual(["30 mcg", "18 mg", "100 mg", "11 mg"]);
    expect(typed("ingredientsPer")).toEqual(["2 capsules"]);
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    await choosePhoto("Supplement Facts", "Serving Size 2 capsules", "Copper 2 mg", "Selenium 55 mcg");
    await userEvent.click(await found(() => page.getByRole("button", { name: "Done" }).query()));
    await expect.poll(() => typed("ingredientName")).toEqual(["Copper", "Selenium"]);
  });

  test("a multivitamin here with zinc 11 mg: a scan of one with 8 mg is no refill of it, and one with 11 mg is", async () => {
    const ingredients = {
      lines: [
        { name: "Zinc", strength: "11 mg" },
        { name: "Iron", strength: "18 mg" },
      ],
    };
    await open({ fixtures: [world(), fx.medication({ name: "Example Daily", ingredients })] });
    const front = {
      lines: ["Example Daily", "made up"].map((text, i) => ({ text, height: i ? 6 : 15 })),
    };
    /** Such a box scanned to its check: whether that takes it for a refill. */
    const isRefill = async (zinc: string) => {
      const table = {
        lines: ["Supplement Facts", "Serving Size 2 capsules", `Zinc ${zinc}`, "Iron 18 mg"].map((text) => ({
          text,
        })),
      };
      // Before the camera runs: the last box's table, read first, would leave this one with no name.
      clock.eachRead((read) => void capture.turn(read < 10 ? front : table, read));
      await userEvent.click(scanButton());
      await expect.poll(() => capture.running).toBe(true);
      await expect.poll(scanCue).toBe("enough");
      await userEvent.click(page.getByRole("button", { name: "Done" }));
      await found(() => document.querySelector("[data-scan-more]"));
      expect(value("name")?.textContent).toBe("Example Daily");
      // Adding a second is offered beside a refill only; else it is the check's one button.
      return document.querySelector("[data-scan-add-new]") !== null;
    };
    expect(await isRefill("8 mg")).toBe(false);
    await userEvent.click(inCheck("Cancel"));
    await waitUntil(() => !document.querySelector("[data-scan-more]"), "the check closed");
    expect(await isRefill("11 mg")).toBe(true);
  });

  test("a contact picked by tap alone is the person's: the label fills the form around it, with no check", async () => {
    await open();
    await userEvent.click(await found(() => pickerInput("prescriber")));
    await userEvent.click(await found(() => page.getByRole("option", { name: /Mira Lark/ }).query()));
    await expect.poll(() => pickerChip("prescriber")).toContain("Dr. Mira Lark");

    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    await turnLabel(8, label("A"));
    await userEvent.click(page.getByRole("button", { name: "Done" }));
    await expect.poll(() => field("name")?.value).toBe("Lisinopril");
    expect(document.querySelector("[data-scan-more]")).toBeNull();
    expect(pickerChip("prescriber")).toContain("Dr. Mira Lark");
  });

  describe("who prescribed it and which pharmacy", () => {
    /** The group's Lisinopril at another strength, so there is one to add, with a prescriber the group has. */
    const other = () => ({
      lines: withLines("A", "DR. MIRA LARK").lines.map((line) => ({
        ...line,
        text: line.text.replace("10 MG", "20 MG"),
      })),
    });
    const at = (css: string) => document.querySelector<HTMLElement>(css);
    const press = async (css: string) => userEvent.click(await found(() => at(css)));
    const turned = async (fields = 9, shown = other()) => {
      await userEvent.click(scanButton());
      await expect.poll(() => capture.running).toBe(true);
      await turnLabel(fields, shown);
    };
    const checked = async () => {
      await userEvent.click(page.getByRole("button", { name: "Done" }));
      await found(() => at("[data-scan-more]"));
      // It is no new strength of the one here, but a second.
      const second = '[data-scan-ask="newStrength"] [data-scan-answer=""]';
      if (at(second)) await press(second);
    };
    const strip = (key: string) =>
      at(`[data-scan-ask="${key}"] [data-scan-strip]`)?.getAttribute("data-scan-strip");

    test("one in Contacts stands linked with no tap; the other is asked under what was read; one Undo takes both back", async () => {
      const device = await open();
      await turned();
      // The running scanner is asked for no still: one that never comes can leave the scan after it dead.
      await expect.poll(() => [capture.photos, capture.held]).toEqual([0, true]);
      await checked();
      expect([strip("prescriber"), strip("pharmacy")]).toEqual([undefined, "words"]);
      expect(at("[data-scan-to-check]")?.textContent).toBe("1 to check");
      expect(at('[data-scan-answered="prescriber"] [data-scan-matched]')).not.toBeNull();
      expect(at('[data-scan-answered="prescriber"]')?.textContent).toMatch(/Dr\. Mira Lark.* in Contacts/);
      const lines = () =>
        [...document.querySelectorAll<HTMLElement>("[data-scan-row-field]")]
          .map((one) => one.dataset.scanRowField!)
          .filter((key) => ["prescriber", "refillsLeft", "pharmacy"].includes(key));
      expect(lines()).toEqual(["prescriber", "refillsLeft"]);
      await press('[data-scan-ask="pharmacy"] [data-scan-answer=""]');
      await expect.poll(() => at("[data-scan-to-check]")).toBeNull();
      // Answered it stands under "Checked", not back among what was read clearly.
      expect(lines()).toEqual(["prescriber", "refillsLeft"]);
      expect(at('[data-scan-part="checked"] [data-scan-answered="pharmacy"]')).not.toBeNull();
      // Said by the person, not found by the app.
      expect(at('[data-scan-answered="pharmacy"] [data-scan-matched]')).toBeNull();
      await userEvent.click(inCheck("Add medication"));
      await waitUntil(() => !at("[data-scan-more]"), "the check closed");
      const row = async () =>
        (await saved(device, "Lisinopril")).find((one) => one.strength === "20 mg" && !one.deleted_at);
      const contacts = () =>
        device.query<{ id: string; name: string }>(
          "SELECT id, name FROM provider WHERE deleted_at IS NULL",
          [],
        );
      const named = async (name: string) => (await contacts()).filter((one) => one.name === name);
      const [doctor] = await named("Dr. Mira Lark");
      const [pharmacy] = await named("Maple Example Pharmacy");
      expect(await row()).toMatchObject({ prescriber_id: doctor?.id, pharmacy_id: pharmacy?.id });
      await userEvent.click(page.getByRole("button", { name: "Undo" }));
      await expect.poll(row).toBeUndefined();
      await expect.poll(() => named("Maple Example Pharmacy")).toEqual([]);
      expect(await named("Dr. Mira Lark")).toHaveLength(1);
    });

    test("a contact found by the app is changed as any answer, and the one said is saved", async () => {
      const device = await open();
      await turned();
      await checked();
      await press('[data-scan-answered="prescriber"] button');
      await press('[data-scan-ask="prescriber"] [data-scan-other]');
      await userEvent.fill(
        await found(() => at('[data-scan-ask="prescriber"] [data-scan-other-box]')),
        "Dr. Noa Placeholder",
      );
      await press('[data-scan-ask="prescriber"] [data-scan-use]');
      await expect
        .poll(() => at('[data-scan-answered="prescriber"]')?.textContent)
        .toContain("Dr. Noa Placeholder");
      expect(at("[data-scan-matched]")).toBeNull();
      await userEvent.click(inCheck("Add medication"));
      await waitUntil(() => !at("[data-scan-more]"), "the check closed");
      const [row] = await device.query<{ name: string }>(
        "SELECT p.name FROM medication m JOIN provider p ON p.id = m.prescriber_id WHERE json_extract(m.ingredients, '$.lines[0].strength') = '20 mg' AND m.deleted_at IS NULL",
        [],
      );
      expect(row?.name).toBe("Dr. Noa Placeholder");
      await userEvent.click(page.getByRole("button", { name: "Undo" }));
      await expect
        .poll(async () =>
          (await saved(device, "Lisinopril")).some((one) => one.strength === "20 mg" && !one.deleted_at),
        )
        .toBe(false);
    });

    test("a name on no list is asked with its row too", async () => {
      await open();
      const lines = other().lines.map((line) => ({
        ...line,
        text: line.text.replace("LISINOPRIL", "LISINQPRYX"),
      }));
      await userEvent.click(scanButton());
      await expect.poll(() => capture.running).toBe(true);
      let nth = 0;
      await expect
        .poll(() => (capture.turn({ lines }, nth++), ["enough", "ready"].includes(scanCue())))
        .toBe(true);
      await expect.poll(() => capture.held).toBe(true);
      await checked();
      await expect.poll(() => strip("name")).toBe("words");
      // With no name near it to offer, what was read is there to tap, and no box is open.
      expect(at('[data-scan-ask="name"] [data-scan-other-box]')).toBeNull();
      await press('[data-scan-ask="name"] [data-scan-answer="LISINQPRYX"]');
      await expect.poll(() => at('[data-scan-answered="name"]')?.textContent).toContain("LISINQPRYX");
    });

    test("the way on to the form takes the contact picked along, whatever the phone's model says, and closing the form asks", async () => {
      // A phone with a model is asked once what the rules left empty: one too slow changes nothing.
      capture.sort = () => Promise.resolve({ failed: "timeout" });
      const device = await open();
      // With no prescriber read, there is something to ask it.
      await turned(8, { lines: other().lines.filter((line) => !line.text.includes("MIRA")) });
      await checked();
      await press('[data-scan-ask="pharmacy"] [data-scan-answer=""]');
      await toForm();
      expect(pickerChip("pharmacy")).toContain("Maple Example Pharmacy");
      expect(field("directions")?.value).toContain("TAKE 1 TABLET");
      expect(capture.asked).toHaveLength(1);
      // Nothing was typed: what the scan filled is the person's too.
      await showFormTab("Refills");
      await userEvent.keyboard("{Escape}");
      await userEvent.click(await found(() => dialogButton("Discard"), { message: "Discard changes?" }));
      await expect.poll(() => !SHEET() && device.location()).toBe(LIST);
    });
  });

  test("fills and marks the fields, writes nothing until Save, and keeps what was typed", async () => {
    const device = await open();
    await userEvent.fill(await found(() => field("strength")), "10 mg daily");
    await userEvent.fill(await found(() => field("dose")), "1 tablet");
    await scan(9, withLines("A", "DR. MIRA LARK"));

    expect(field("name")?.value).toBe("Lisinopril");
    expect(field("strength")?.value).toBe("10 mg daily");
    expect(field("dose")?.value).toBe("1 tablet");
    expect(field("form")?.value).toBe("tablet");
    expect(field("directions")?.value).toBe("TAKE 1 TABLET BY MOUTH ONCE DAILY IN THE MORNING");
    expect(field("refillsLeft")?.value).toBe("2");
    expect(field("lastFilledOn")?.value).toBe("2026-12-04");
    expect(scheduleIs()).toBe("scheduled");
    expect(FORM()?.querySelector('[data-scanned="proposed"]')?.textContent).toContain("Proposed: check it");
    expect(marked()).toContain("name");
    expect(marked()).not.toContain("strength");
    // Only the name and the strength are ever sure: the rest is to look at.
    expect(formTabMarker("Details")).toBe("check");
    expect(formTabMarker("Refills")).toBe("check");
    // The contact there is, and a new one that isn't written yet.
    expect(pickerChip("prescriber")).toContain("Dr. Mira Lark");
    expect(pickerChip("pharmacy")).toContain("Maple Example Pharmacy");
    const pharmacies = () =>
      device.query("SELECT id FROM provider WHERE name = 'Maple Example Pharmacy'", []);
    expect(await pharmacies()).toHaveLength(0);
    expect(await saved(device, "Lisinopril")).toHaveLength(1);

    await userEvent.click(submit());
    await expect.poll(async () => (await saved(device, "Lisinopril")).length).toBe(2);
    expect(await pharmacies()).toHaveLength(1);
  });

  test("what a scan fills long after the last tap is the person's too: closing the form asks", async () => {
    await open();
    // Typed and taken out again: the scan fills the form with no check, and nothing in it is typed.
    await userEvent.fill(await found(() => field("dose")), "1");
    await userEvent.fill(await found(() => field("dose")), "");
    let answer = () => {};
    capture.sort = () => new Promise((resolve) => (answer = () => resolve({ failed: "timeout" })));
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    await turnLabel(8, label("A"));
    await userEvent.click(page.getByRole("button", { name: "Done" }));
    await expect.poll(() => capture.asked.length).toBe(1);
    // eslint-disable-next-line caretook/no-fixed-sleep -- past the time a sheet counts a new value as the last tap's (`useSheetChanges`)
    await new Promise((r) => setTimeout(r, OWN_CHANGE_MS + 100));
    expect(field("name")?.value).toBe("");
    answer();
    await expect.poll(() => field("name")?.value).toBe("Lisinopril");
    await waitUntil(() => !document.querySelector("[data-scan-screen]"), "the scan closed");
    await showFormTab("Refills");
    await userEvent.keyboard("{Escape}");
    await found(() => dialogButton("Discard"), { message: "Discard changes?" });
  });

  // Three letters off: too far for one listed name to be clearly it (one or two would be, `nearDrug`).
  test("a name on no list fills as read with the nearest to pick, and saves as it stands; other words leave the schedule unknown", async () => {
    const device = await open();
    const lines = label("A").lines.map((line) => ({
      ...line,
      text: line.text
        .replace("LISINOPRIL", "HYDRXCHLXRXTHIAZIDE")
        .replace("10 MG TABLET", "10 MG")
        .replace("ONCE DAILY IN THE MORNING", "AS DIRECTED"),
    }));
    // With no listed name, no row is known to be the medicine's: each look doubts a strength with no form after it,
    // and enough that say the same make it sure.
    await scan(7, { lines });
    expect(field("strength")?.closest("[data-scanned]")?.getAttribute("data-scanned")).toBe("scanned");
    expect(field("name")?.value).toBe("HYDRXCHLXRXTHIAZIDE");
    expect(marked()).toContain("name");
    const offered = () => FORM()?.querySelector("[data-name-read]");
    expect(offered()?.textContent).toContain("Hydrochlorothiazide");
    expect(scheduleIs()).toBe("unknown");
    // One tap takes a pick, and the picks go.
    await userEvent.click(page.getByRole("button", { name: "Hydrochlorothiazide", exact: true }));
    expect(field("name")?.value).toBe("Hydrochlorothiazide");
    await expect.poll(offered).toBeNull();
    await userEvent.click(submit());
    await expect.poll(async () => (await saved(device, "Hydrochlorothiazide")).length).toBe(1);
  });

  // The user, 2026-12-24: "We should flag when we aren't certain not show a green check."
  test("directions read from rows cut at their start fill as read, unsaid in the check, with a ? on the form", async () => {
    await open();
    const lines = label("A").lines.map((line) => ({
      ...line,
      text: line.text.replace("TAKE 1 TABLET BY MOUTH", "AKE 1 TABLET BY MOUTH"),
    }));
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    await turnLabel(8, { lines });
    await userEvent.click(page.getByRole("button", { name: "Done" }));
    await waitUntil(() => !document.querySelector("[data-scan-screen]"), "the scan closed");
    // The check shows no directions, and says that Add leaves them out.
    expect(document.querySelector("[data-scan-review]")?.textContent).not.toContain("AKE 1 TABLET");
    expect(document.querySelector("[data-scan-left-out]")).not.toBeNull();
    await toForm();
    expect(field("directions")?.value).toBe("AKE 1 TABLET BY MOUTH ONCE DAILY IN THE MORNING");
    const mark = field("directions")?.closest("[data-scanned]");
    expect(mark?.getAttribute("data-scanned")).toBe("doubt");
    expect(mark?.querySelector('[data-doubt-mark="words"]')).not.toBeNull();
    // The name was read whole: no doubt, and the mark every scanned field carries, which calls nothing confirmed.
    const name = field("name")?.closest("[data-scanned]");
    expect(name?.getAttribute("data-scanned")).toBe("scanned");
    expect(name?.querySelector("[data-doubt-mark]")).toBeNull();
    const line = document.querySelector("[data-scan-filled]");
    expect(line?.textContent).toContain("Filled from your scan: compare with the label.");
    expect(line?.querySelector(".sr-only")?.textContent).toMatch(/^Filled \d+ fields from your scan/);
    // The tab that holds the doubt says so, until the person has changed that field.
    expect(formTabMarker("Details")).toBe("check");
    // One line names what to look at, and nothing the scan was sure of: a tap goes to the field on its tab.
    const looks = () =>
      [...document.querySelectorAll("[data-scan-look-field]")].map((one) =>
        one.getAttribute("data-scan-look-field"),
      );
    expect(looks()).toContain("directions");
    expect(looks()).not.toContain("name");
    expect(looks()).not.toContain("strength");
    await userEvent.click(
      page.elementLocator(
        await found(() => document.querySelector<HTMLElement>('[data-scan-look-field="directions"]')),
      ),
    );
    await expect.poll(() => document.activeElement).toBe(field("directions"));
    expect(field("directions")?.checkVisibility()).toBe(true);
    // Said to be probably wrong, with a "?" that opens why, until the person changes them.
    const note = () => document.querySelector<HTMLElement>("[data-directions-note]");
    const why = page.elementLocator(await found(note)).getByRole("button");
    await userEvent.click(why);
    await expect.element(why).toHaveAttribute("aria-expanded", "true");
    expect(document.activeElement).not.toBe(field("directions"));
    expect(note()).not.toBeNull();
    await userEvent.fill(
      page.elementLocator(await found(() => field("directions"))),
      "Take 1 tablet by mouth once daily",
    );
    await expect.poll(looks).not.toContain("directions");
    expect(note()).toBeNull();
  });

  test("doubts on other tabs: the Check line names each, a picker and the Refills tab carry the mark, and it goes with the last field", async () => {
    await open();
    const lines = label("A")
      .lines.filter((line) => /MAPLE|LISINOPRIL|QTY/.test(line.text))
      .map((line) => ({ ...line, text: line.text.replace(" TABLET", "") }));
    await scan(4, { lines });
    const looks = () =>
      [...document.querySelectorAll("[data-scan-look-field]")].map((one) =>
        one.getAttribute("data-scan-look-field"),
      );
    expect(looks()).toEqual(["pharmacy", "quantity"]);
    expect(formTabMarker("Essentials")).toBe("check");
    expect(formTabMarker("Refills")).toBe("check");
    // The picker carries the same mark as a typed field.
    const picker = await found(() => FORM()?.querySelector<HTMLElement>('[data-provider-picker="pharmacy"]'));
    expect(picker.closest("[data-scanned]")?.getAttribute("data-scanned")).toBe("doubt");
    expect(picker.closest("[data-scanned]")?.querySelector('[data-doubt-mark="words"]')).not.toBeNull();
    // Taking the scanned shop off answers its doubt: no native input says so, the picker does.
    await userEvent.click(
      page.elementLocator(await found(() => picker.querySelector<HTMLElement>("li[data-chip] button"))),
    );
    await expect.poll(looks).toEqual(["quantity"]);
    expect(formTabMarker("Essentials")).not.toBe("check");
    // The last one: its button opens its tab at the field, and the line and the tab's mark go once it is changed.
    await userEvent.click(
      page.elementLocator(
        await found(() => document.querySelector<HTMLElement>('[data-scan-look-field="quantity"]')),
      ),
    );
    await expect.poll(() => document.activeElement).toBe(field("quantity"));
    await userEvent.fill(page.elementLocator(await found(() => field("quantity"))), "60");
    await expect.poll(() => formTabMarker("Refills")).toBe("content");
    expect(document.querySelector("[data-scan-look]")).toBeNull();
  });

  test("a supplement named by a salt's word fills as read; a salt's word alone leaves the box empty and is shown; a name read right that no list holds is kept as read, and Save takes it", async () => {
    const device = await open();
    const named = (name: string) =>
      label("A").lines.map((line) => ({ ...line, text: line.text.replace("LISINOPRIL", name) }));
    await scan(7, { lines: named("MAGNESIUM") });
    expect(field("name")?.value).toBe("MAGNESIUM");
    await scan(7, { lines: named("HCL") });
    expect(field("name")?.value).toBe("");
    expect(FORM()?.querySelector("[data-name-read]")?.textContent).toContain("HCL");
    await scan(7, { lines: named("QWERTYZOL") });
    expect(field("name")?.value).toBe("QWERTYZOL");
    expect(FORM()?.querySelector("[data-name-read]")).toBeNull();
    await userEvent.click(submit());
    await expect.poll(async () => (await saved(device, "QWERTYZOL")).length).toBe(1);
  });

  test("the schedule read follows the directions as they are corrected, and is cleared where they say none (B-4166)", async () => {
    const device = await open();
    await scan(8, label("A"));
    const proposed = () => FORM()?.querySelector('[data-scanned="proposed"]');
    expect(scheduleIs()).toBe("scheduled");
    const directions = async (says: string) => {
      await showFormTab("Details");
      await userEvent.fill(await found(() => field("directions")), says);
    };
    await directions("Take 1 tablet by mouth as directed");
    await expect.poll(scheduleIs).toBe("unknown");
    expect(proposed()).toBeNull();
    await directions("Take 1 tablet by mouth twice daily");
    await expect.poll(scheduleIs).toBe("scheduled");
    expect(proposed()).not.toBeNull();
    await userEvent.click(submit());
    await expect.poll(async () => (await saved(device, "Lisinopril")).length).toBe(2);
    const { schedule } = (await saved(device, "Lisinopril")).find((one) => one.rx_number === "6104427")!;
    expect((JSON.parse(String(schedule)) as { slots: unknown[] }).slots).toHaveLength(2);
  });

  test("the times misread go when the corrected directions can't be read; ones only near what they say are in doubt until the person changes them, and theirs then stay (B-4166)", async () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    onTestFinished(() => {
      reader.gone = false;
      said.mockRestore();
    });
    await open();
    await scan(8, label("A"));
    const mark = () =>
      FORM()?.querySelector('[data-scanned-field="schedule"]')?.getAttribute("data-scanned") ?? null;
    const asked = () => FORM()?.parentElement?.querySelector('[data-scan-look-field="schedule"]') ?? null;
    expect(mark()).toBe("proposed");
    await showFormTab("Details");
    reader.gone = true;
    await userEvent.fill(await found(() => field("directions")), "Take 1 tablet by mouth twice daily");
    await expect.poll(scheduleIs).toBe("unknown");
    expect(said).toHaveBeenCalled();
    reader.gone = false;
    // By the clock, or only while there is pain?
    await userEvent.fill(await found(() => field("directions")), "Take 1 tablet every 4 hours for pain");
    await expect.poll(scheduleIs).toBe("interval");
    expect(mark()).toBe("doubt");
    expect(asked()).not.toBeNull();
    await userEvent.fill(await found(() => field("directions")), "Take 1 tablet by mouth twice daily");
    await expect.poll(mark).toBe("proposed");
    expect(asked()).toBeNull();
    await userEvent.fill(await found(() => field("directions")), "Take 1 tablet every 4 hours for pain");
    await expect.poll(mark).toBe("doubt");
    await showFormTab("Essentials");
    await userEvent.click(page.getByRole("radio", { name: "As needed" }));
    await expect.poll(mark).toBeNull();
    expect(asked()).toBeNull();
    await showFormTab("Details");
    await userEvent.fill(await found(() => field("directions")), "Take 1 tablet by mouth twice daily");
    // The reader has answered: a few frames go by.
    for (let frame = 0; frame < 10; frame++) await new Promise(requestAnimationFrame);
    expect(scheduleIs()).toBe("asNeeded");
  });

  test("setup's times of day read from a scan carry its mark, in doubt where only near, until one is tapped", async () => {
    await open({
      route: [{ path: "/app/groups/:groupId/setup/medications", module: setupMedications }],
      url: LIST.replace(/medications.*$/, "setup/medications"),
      fixtures: [
        medicationPass({ name: "Morning", time: "08:00", sortOrder: 0 }),
        medicationPass({ name: "Bedtime", time: "21:30", sortOrder: 1 }),
      ],
    });
    const lines = label("A").lines.map((line) => ({
      ...line,
      text: line.text.replace("IN THE MORNING", "IN THE EVENING"),
    }));
    await userEvent.click(await found(() => document.querySelector<HTMLElement>("[data-scan-button]")));
    await scanOn(8, { lines });
    const form = () => document.querySelector("[data-medication-form]");
    const pill = (id: string) => form()?.querySelector<HTMLElement>(`[data-pill="${id}"]`);
    const mark = () =>
      form()?.querySelector('[data-scanned-field="schedule"]')?.getAttribute("data-scanned") ?? null;
    await expect.poll(() => pill("bedtime")?.getAttribute("aria-pressed")).toBe("true");
    expect(mark()).toBe("doubt");
    expect(document.querySelector('[data-scan-look-field="schedule"]')).not.toBeNull();
    await userEvent.click(await found(() => pill("morning")));
    await expect.poll(mark).toBeNull();
    // The tap that took the mark off is kept.
    expect(pill("morning")?.getAttribute("aria-pressed")).toBe("true");
  });

  test("a second label takes the first one's place, but not a correction, a type the person chose or a time added by its button", async () => {
    await open();
    const first = withLines("A", "DR. MIRA LARK").lines.map((line) => ({
      ...line,
      text: line.text.replace("ONCE DAILY IN THE MORNING", "TWICE DAILY"),
    }));
    await scan(9, { lines: first });
    // The button sends no input event: the tap itself is the person's change to the schedule.
    await userEvent.click(page.getByRole("button", { name: "Add a time" }));
    const added = page.getByRole("button", { name: "Remove time 1" });
    await expect.element(added).toBeInTheDocument();
    await userEvent.fill(await found(() => field("name")), "Lisinopril (mine)");
    await userEvent.keyboard("{Tab}");
    await userEvent.click(page.getByRole("radio", { name: "Supplement" }));
    await scan(9, label("B"));
    expect(field("name")?.value).toBe("Lisinopril (mine)");
    expect(document.querySelector<HTMLInputElement>('input[name="type"]:checked')?.value).toBe("supplement");
    expect(field("strength")?.value).toBe("500 mg");
    expect(field("rxNumber")?.value).toBe(label("B").fields.rxNumber);
    await expect.element(added).toBeInTheDocument();
  });

  test("shows its button while either scan is switched on, and none with both off", async () => {
    onTestFinished(clearFlagOverrides);
    await open();
    await expect.element(scanButton()).toBeVisible();
    setFlagOverride("listScan", false);
    await expect.element(scanButton()).toBeVisible();
    setFlagOverride("labelScan", false);
    await expect.poll(() => document.querySelectorAll("[data-scan-button]").length).toBe(0);
    setFlagOverride("listScan", true);
    await expect.element(scanButton()).toBeVisible();
  });

  test("a phone too old for it gets the paste button in its place", async () => {
    capture.can = false;
    await open();
    await expect.element(page.getByRole("button", { name: "Paste a list", exact: true })).toBeVisible();
    expect(scanButton().query()).toBeNull();
  });
});

// A whole list, from a photo: the rows are checked, saved together and taken back together.
const TABLE = MEDICATION_PAGES.find((one) => one.id === "TablePasted")!;
/** A portal's list, a line under a line, as a camera sees it. */
const PORTAL = MEDICATION_PAGES.find((one) => one.id === "PortalList")!;
const pickPhoto = async () => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 40;
  canvas.getContext("2d")!.fillRect(0, 0, 40, 40);
  const files = new DataTransfer();
  files.items.add(new File([encoded(canvas)], "photo.png", { type: "image/png" }));
  const input = await found(() => document.querySelector<HTMLInputElement>("[data-scan-photo]"));
  input.files = files.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
};
const reviewRows = () =>
  [...document.querySelectorAll("[data-scan-review] [data-scan-row]")].map((row) => [
    row.getAttribute("data-scan-row"),
    ...[...row.querySelectorAll("[data-scan-badge]")].map((badge) => badge.getAttribute("data-scan-badge")),
  ]);
/** The check's other lines, closed until a tap. */
const openOthers = async () =>
  userEvent.click(
    page.elementLocator(
      await found(() => document.querySelector<HTMLElement>("[data-scan-part=others] summary")),
    ),
  );
/** The yes to what the card asks about, once it is this one. */
const yesTo = async (name: string) => {
  const card = await found(() => {
    const now = document.querySelector<HTMLElement>("[data-scan-now]");
    return now?.textContent.includes(name) ? now : null;
  });
  await userEvent.click(
    page.elementLocator(await found(() => card.querySelector<HTMLElement>("[data-scan-yes]"))),
  );
};
const live = (device: Awaited<ReturnType<typeof open>>) =>
  device.query<{ name: string; status: string }>(
    "SELECT name, status FROM medication WHERE deleted_at IS NULL AND name IN ('Aspirin', 'Warfarin') ORDER BY name",
    [],
  );

describe("a whole list", () => {
  test("is checked row by row, saved together, and taken back by one Undo", async () => {
    const device = await open({ fixtures: [world(), allergy({ substance: "Aspirin" })] });
    const entries = () => device.query("SELECT id FROM timeline_entry WHERE deleted_at IS NULL", []);
    const before = (await entries()).length;
    await userEvent.click(scanButton());
    capture.still = { lines: [...TABLE.lines], barcodes: [], pages: 1, pagesRead: 1 };
    await pickPhoto();
    // Lisinopril 10 mg is in the group, and the page words its directions anew: it stands as an update, which
    // says over its name that the group has it. The page says Warfarin was stopped.
    // Aspirin's one doubt is its directions, which the page doesn't give: its tick doesn't stand for them.
    await expect.poll(reviewRows).toEqual([["ticked"], ["unticked"], ["unticked", "stopped"]]);
    expect(await live(device)).toEqual([]);
    // The one row that matches an allergy on file says so.
    await expect
      .poll(
        () => [...document.querySelectorAll("[data-scan-warning]")].filter((one) => one.textContent).length,
      )
      .toBe(1);

    await openOthers();
    await userEvent.click(page.getByRole("checkbox", { name: /^Add Warfarin 5 mg/ }));
    await userEvent.click(page.getByRole("button", { name: /^Add 2 / }));
    await expect
      .poll(() => live(device))
      .toEqual([
        { name: "Aspirin", status: "current" },
        { name: "Warfarin", status: "discontinued" },
      ]);
    // Nothing of the person's was in the form, so the sheet has gone to the list.
    await expect.poll(() => !SHEET() && device.location()).toBe(LIST);

    const toast = await found(() => document.querySelector<HTMLElement>("[data-medications-scanned]"));
    expect(toast.textContent).toContain("2 medications added");
    await userEvent.click(page.elementLocator(toast).getByRole("button", { name: "Undo" }));
    await expect.poll(() => live(device)).toEqual([]);
    expect((await entries()).length).toBe(before);
  });

  test("each current one it added stands in the list with its schedule to set; a tap sets that one alone and leaves the list's Undo, which then says what stays", async () => {
    const device = await open();
    await userEvent.click(scanButton());
    capture.still = listOf(
      ["Amlodipine", "5 mg", "Take 1 tablet daily"],
      ["Atorvastatin", "20 mg", "Take 1 tablet at bedtime"],
    );
    await pickPhoto();
    await userEvent.click(await found(() => page.getByRole("button", { name: /^Add \d / }).query()));
    await expect.poll(() => !SHEET() && device.location()).toBe(LIST);
    const added = () =>
      device.query<{ id: string; type: string }>(
        "SELECT id, json_extract(schedule, '$.type') AS type FROM medication WHERE deleted_at IS NULL AND name IN ('Amlodipine', 'Atorvastatin') ORDER BY name",
        [],
      );
    await expect.poll(async () => (await added()).length).toBe(2);
    const [first, second] = await added();
    const strips = () =>
      [...document.querySelectorAll<HTMLElement>("[data-schedule-strip]")].map(
        (one) => one.dataset.scheduleStrip,
      );
    await expect.poll(strips).toEqual(expect.arrayContaining([first!.id, second!.id]));
    await userEvent.click(
      await found(() =>
        document.querySelector<HTMLElement>(`[data-schedule-strip="${first?.id}"] [data-pill="morning"]`),
      ),
    );
    await expect.poll(async () => (await added()).map(({ type }) => type)).toEqual(["scheduled", "unknown"]);
    const toast = await found(() => document.querySelector<HTMLElement>("[data-medications-scanned]"));
    await userEvent.click(page.elementLocator(toast).getByRole("button", { name: "Undo" }));
    await expect.poll(async () => (await added()).map(({ id }) => id)).toEqual([first!.id]);
  });

  /** A pasted table of these rows: name with strength and form, strength, directions. */
  const listOf = (...rows: [name: string, strength: string, directions: string][]) => ({
    lines: [
      { text: "Medication\tDose\tInstructions\tStatus" },
      ...rows.map(([name, strength, directions]) => ({
        text: `${name} ${strength} tablet\t${strength}\t${directions}\tActive`,
      })),
    ],
    barcodes: [],
    pages: 1,
    pagesRead: 1,
  });
  const lisinoprils = (device: Awaited<ReturnType<typeof open>>) =>
    device.query<{ strength: string; directions: string; schedule: string; dose: string }>(
      "SELECT json_extract(ingredients, '$.lines[0].strength') AS strength, directions, schedule, dose FROM medication WHERE deleted_at IS NULL AND name = 'Lisinopril' ORDER BY strength",
      [],
    );
  /** Rows with their schedule read: the store's own spacing of it says nothing. */
  const read = <Row extends { schedule: string }>(rows: Row[]) =>
    rows.map((row) => ({ ...row, schedule: JSON.parse(row.schedule) as unknown }));
  /** The row that would change what the group has, on its card or, said yes to, in Checked. */
  const updateRows = () =>
    [
      ...document.querySelectorAll(
        "[data-scan-now] [data-scan-row], [data-scan-part=checked] [data-scan-row]",
      ),
    ].filter((row) => row.querySelector("[data-scan-change]"));
  /** The line under a new row's directions, by the row's name. */
  const underDirections = (name: string) =>
    [...document.querySelectorAll("[data-scan-review] [data-scan-row]")]
      .find((row) => row.querySelector('[data-scan-value="name"]')?.textContent?.includes(name))
      ?.querySelector(
        '[data-scan-row-field="directions"] [data-scan-under], [data-scan-value="directions"] [data-scan-under]',
      )?.textContent ?? null;
  const sayAll = () => found(() => document.querySelector<HTMLElement>("[data-scan-say-all]"));
  const lineOf = (name: string) =>
    [...document.querySelectorAll<HTMLElement>("[data-scan-review] [data-scan-row]")].find((row) =>
      row.textContent.includes(name),
    );
  const directionsAnswer = (name: string, answer: "yes" | "fix") =>
    found(() =>
      lineOf(name)?.querySelector<HTMLElement>(
        `[data-scan-ask$="-directions"] [data-scan-answer="${answer}"]`,
      ),
    );
  const storedAs = async (device: Awaited<ReturnType<typeof open>>, name: string) =>
    (await saved(device, name)).map((one) => [
      one.strength,
      one.directions,
      (JSON.parse(String(one.schedule)) as { type: string }).type,
    ]);
  const changesOf = (row: Element | undefined) =>
    [...(row?.querySelectorAll("[data-scan-change]") ?? [])].map((one) =>
      one.getAttribute("data-scan-change"),
    );

  test("a row of a medicine the group has says old → new, updates it only once ticked, and one Undo takes all back", async () => {
    const device = await open();
    const was = await lisinoprils(device);
    await userEvent.click(scanButton());
    capture.still = listOf(
      ["Lisinopril", "20 mg", "Take 1 tablet by mouth twice daily"],
      ["Aspirin", "81 mg", "Take 1 tablet by mouth daily"],
    );
    await pickPhoto();
    await userEvent.click(await directionsAnswer("Aspirin", "yes"));
    // On the card, unticked: its strength, its directions, and the dose times that follow from them.
    await expect
      .poll(() => updateRows().map((row) => row.getAttribute("data-scan-row")))
      .toEqual(["unticked"]);
    expect(changesOf(updateRows()[0])).toEqual(["strength", "directions", "schedule"]);
    expect(updateRows()[0]?.textContent).toContain("10 mg → 20 mg");

    // Left unticked, it changes nothing: only the other row is added.
    await expect.element(page.getByRole("button", { name: /^Add 1 / })).toBeVisible();
    await yesTo("Lisinopril");
    // Its directions asked next, for what was checked says only what is saved: the tick given before stays.
    await expect
      .poll(() => document.querySelector("[data-scan-now]")?.textContent)
      .toContain("Are the directions right?");
    await userEvent.click(await directionsAnswer("Lisinopril", "yes"));
    await expect.element(page.getByRole("checkbox", { name: /^Update Lisinopril/ })).toBeChecked();
    await userEvent.click(page.getByRole("button", { name: "Add 1, update 1" }));

    await expect.poll(async () => (await lisinoprils(device)).map((one) => one.strength)).toEqual(["20 mg"]);
    const [now] = read(await lisinoprils(device));
    expect(now?.directions).toBe("Take 1 tablet by mouth twice daily");
    expect((now?.schedule as { slots?: unknown[] } | undefined)?.slots).toHaveLength(2);
    // The usual dose is never a list's to change.
    expect(now?.dose).toBe(was[0]?.dose);
    expect(await live(device)).toEqual([{ name: "Aspirin", status: "current" }]);

    const toast = await found(() => document.querySelector<HTMLElement>("[data-medications-updated]"));
    expect(toast.textContent).toContain("1 added, 1 updated");
    await userEvent.click(page.elementLocator(toast).getByRole("button", { name: "Undo" }));
    await expect.poll(async () => read(await lisinoprils(device))).toEqual(read(was));
    expect(await live(device)).toEqual([]);
  });

  test("a row that says nothing new is folded away; one with new directions that say the same number of doses keeps its times", async () => {
    const device = await open();
    const was = await lisinoprils(device);
    const metformin = () =>
      device.query<{ directions: string; schedule: string }>(
        "SELECT directions, schedule FROM medication WHERE deleted_at IS NULL AND name = 'Metformin'",
        [],
      );
    const times = await metformin();
    await userEvent.click(scanButton());
    capture.still = listOf(
      ["Lisinopril", "10 mg", "Once every morning, with or without food."],
      ["Metformin", "500 mg", "Take 1 tablet two times a day with food"],
    );
    await pickPhoto();
    await expect.poll(() => updateRows().length).toBe(1);
    // Metformin: twice a day before and after, so only its directions change.
    expect(changesOf(updateRows()[0])).toEqual(["directions"]);
    expect(updateRows()[0]?.querySelector("[data-scan-update-stays]")).not.toBeNull();
    // Lisinopril, as the group has it: under the fold, saying so, and not among the updates.
    const fold = await found(() => document.querySelector<HTMLDetailsElement>("[data-scan-here]"));
    expect(fold.querySelectorAll("[data-scan-row]")).toHaveLength(1);
    expect(fold.querySelector('[data-scan-update="0"]')).not.toBeNull();
    // It has no tick of its own: "Add as a new one" is its one way in.
    expect(fold.querySelector('input[type="checkbox"]')).toBeNull();
    expect(fold.querySelector('[data-scan-as="new"]')).not.toBeNull();

    // With nothing else to change, the yes to its directions is the yes to it.
    await userEvent.click(await directionsAnswer("Metformin", "yes"));
    await userEvent.click(page.getByRole("button", { name: "Update 1" }));
    await expect
      .poll(async () => (await metformin()).map((one) => one.directions))
      .toEqual(["Take 1 tablet two times a day with food"]);
    expect(read(await metformin()).map((one) => one.schedule)).toEqual(
      read(times).map((one) => one.schedule),
    );
    expect(read(await lisinoprils(device))).toEqual(read(was));
  });

  test("Add as a new one adds a second beside the one the group has, and can be turned back", async () => {
    const device = await open();
    await userEvent.click(scanButton());
    capture.still = listOf(
      ["Lisinopril", "20 mg", "Once every morning, with or without food."],
      ["Aspirin", "81 mg", "Take 1 tablet by mouth daily"],
    );
    await pickPhoto();
    await userEvent.click(await directionsAnswer("Aspirin", "yes"));
    await expect.poll(() => changesOf(updateRows()[0])).toEqual(["strength"]);
    await userEvent.click(page.getByRole("button", { name: "Add as a new one" }));
    await expect.poll(() => lineOf("Lisinopril")?.getAttribute("data-scan-row")).toBe("ticked");
    // Its directions are still to be said right, so it stands on the card. Back: it is asked again as an update, unticked, for its lines are only now in view. Then a second medicine.
    const change = async () =>
      userEvent.click(
        page.elementLocator(
          await found(() => lineOf("Lisinopril")?.querySelector<HTMLElement>("[data-scan-reopen]")),
        ),
      );
    await userEvent.click(page.getByRole("button", { name: "Update the one you have" }));
    await expect
      .poll(() => document.querySelector("[data-scan-act=change]")?.textContent)
      .toContain("Lisinopril");
    await yesTo("Lisinopril");
    await expect.element(page.getByRole("button", { name: "Add 1, update 1" })).toBeVisible();
    await change();
    await userEvent.click(page.getByRole("button", { name: "Add as a new one" }));
    await userEvent.click(page.getByRole("button", { name: /^Add 2 / }));
    await expect
      .poll(async () => (await lisinoprils(device)).map((one) => one.strength))
      .toEqual(["10 mg", "20 mg"]);
  });

  test("a row of every so many hours, new or an update of nothing but directions, says the clock time its first dose is saved with; the yes to such an update's directions is its tick", async () => {
    const device = await open();
    await userEvent.click(scanButton());
    capture.still = listOf(
      ["Lisinopril", "10 mg", "Take 1 tablet every 8 hours"],
      ["Aspirin", "81 mg", "Take 1 tablet every 12 hours"],
    );
    await pickPhoto();
    await expect.poll(() => underDirections("Aspirin")).toBeTruthy();
    const added = underDirections("Aspirin");
    await userEvent.click(await directionsAnswer("Aspirin", "yes"));
    await expect.poll(() => changesOf(updateRows()[0])).toEqual(["directions", "schedule"]);
    const update = updateRows()[0]?.querySelector('[data-scan-change="schedule"]')?.textContent;
    // The review stays open past the minute it was read in: what it said is still what is saved.
    vi.setSystemTime(Date.now() + 3 * 60_000);
    onTestFinished(() => void vi.useRealTimers());
    await userEvent.click(await directionsAnswer("Lisinopril", "yes"));
    await expect.element(page.getByRole("checkbox", { name: /^Update Lisinopril/ })).toBeChecked();
    expect(document.querySelector("[data-scan-part=checked]")?.textContent).toContain("Lisinopril");
    await userEvent.click(page.getByRole("button", { name: "Add 1, update 1" }));
    const starts = async (name: string) =>
      (await saved(device, name))
        .map((one) => JSON.parse(String(one.schedule)) as { type: string; startsAt?: string })
        .find((one) => one.type === "interval")?.startsAt;
    await expect.poll(() => starts("Aspirin")).toBeTruthy();
    // Read where the care recipient lives, whatever zone the phone is in.
    const timeThere = async (name: string) =>
      new Date((await starts(name))!).toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
        timeZone: TEST_TIME_ZONE,
      });
    expect(added).toContain(await timeThere("Aspirin"));
    expect(update).toContain(await timeThere("Lisinopril"));
    expect((await lisinoprils(device)).map((one) => one.directions)).toEqual(["Take 1 tablet every 8 hours"]);
  });

  test("only a row added with directions that give no times says none were read", async () => {
    await open();
    await userEvent.click(scanButton());
    capture.still = {
      ...listOf(
        ["Carvedilol", "25 mg", "Take 1 tablet four times a day"],
        ["Ibuprofen", "200 mg", "Take 1 tablet as needed"],
        ["Aspirin", "81 mg", "Take 1 tablet by mouth daily"],
      ),
    };
    capture.still.lines = [
      ...capture.still.lines,
      { text: "Warfarin 5 mg tablet\t5 mg\tTake 1 tablet four times a day\tDiscontinued" },
    ];
    await pickPhoto();
    await expect.poll(() => reviewRows().length).toBe(4);
    const none = textOf(scanText)("list.noTimes");
    expect(underDirections("Carvedilol")).toBe(none);
    expect(underDirections("Ibuprofen")).not.toBe(none);
    expect(underDirections("Aspirin")).not.toBe(none);
    expect(underDirections("Warfarin")).toBeNull();
  });

  test("a list of stopped medicines alone still has the one tap for all their directions, which are saved", async () => {
    const device = await open();
    await userEvent.click(scanButton());
    const list = listOf(
      ["Warfarin", "5 mg", "Take 1 tablet by mouth daily"],
      ["Aspirin", "81 mg", "Take 1 tablet by mouth daily"],
    );
    capture.still = {
      ...list,
      lines: list.lines.map(({ text }) => ({ text: text.replace(/Active$/, "Discontinued") })),
    };
    await pickPhoto();
    await userEvent.click(await sayAll());
    for (const name of [/Warfarin/, /Aspirin/]) await userEvent.click(page.getByRole("checkbox", { name }));
    await userEvent.click(page.getByRole("button", { name: /^Add 2 / }));
    await expect
      .poll(async () => (await storedAs(device, "Warfarin"))[0]?.[1])
      .toBe("Take 1 tablet by mouth daily");
  });

  /** A pasted table like `listOf`'s, each row with its own word of state. */
  const statesOf = (...rows: [name: string, strength: string, state: string][]) => ({
    ...listOf(),
    lines: [
      { text: "Medication\tDose\tInstructions\tStatus" },
      ...rows.map(([name, strength, state]) => ({
        text: `${name} ${strength} tablet\t${strength}\tTake 1 tablet by mouth daily\t${state}`,
      })),
    ],
  });
  const stopsOf = (device: Awaited<ReturnType<typeof open>>, name: string) =>
    device.query<{ id: string; status: string; stop_reason: string | null; stopped_on: string | null }>(
      "SELECT id, status, stop_reason, stopped_on FROM medication WHERE deleted_at IS NULL AND name = ?",
      [name],
    );

  test("a line that says a medicine here was stopped stops that one once said yes to, adds no second, and Undo puts it back", async () => {
    const device = await open();
    const was = await stopsOf(device, "Lisinopril");
    expect(was).toMatchObject([{ status: "current" }]);
    await userEvent.click(scanButton());
    capture.still = statesOf(
      ["Lisinopril", "20 mg", "Discontinued 03/02/2020"],
      ["Aspirin", "81 mg", "Active"],
    );
    await pickPhoto();
    await userEvent.click(await directionsAnswer("Aspirin", "yes"));
    // In sight, not among the lines left out, and not ticked for the person.
    const card = await found(() => document.querySelector<HTMLElement>('[data-scan-act="stop"]'));
    expect(card.textContent).toMatch(/20\smg.*10\smg/);
    await expect.element(page.getByRole("button", { name: /^Add 1 / })).toBeVisible();
    await yesTo("Lisinopril");
    await expect.element(page.getByRole("checkbox", { name: /^Stop Lisinopril/ })).toBeChecked();
    await userEvent.click(page.getByRole("button", { name: "Add 1, stop 1" }));

    // Listed as started later than the day printed: stopped on a day nobody knows.
    await expect
      .poll(() => stopsOf(device, "Lisinopril"))
      .toEqual([{ id: was[0]!.id, status: "discontinued", stop_reason: "other", stopped_on: null }]);
    const toast = await found(() => document.querySelector<HTMLElement>("[data-medications-updated]"));
    await userEvent.click(page.elementLocator(toast).getByRole("button", { name: "Undo" }));
    await expect.poll(() => stopsOf(device, "Lisinopril")).toEqual(was);
    expect(await live(device)).toEqual([]);
  });

  test("a stopped line left unticked changes nothing; one the group has as stopped already has nothing to tick", async () => {
    const device = await open({
      fixtures: [
        world(),
        fx.medication({
          name: "Warfarin",
          strength: "5 mg",
          status: "discontinued",
          stopReason: "other",
          schedule: { type: "unknown" },
        }),
      ],
    });
    const was = [await stopsOf(device, "Lisinopril"), await stopsOf(device, "Warfarin")];
    await userEvent.click(scanButton());
    capture.still = statesOf(
      ["Lisinopril", "10 mg", "Discontinued"],
      ["Warfarin", "5 mg", "Discontinued"],
      ["Aspirin", "81 mg", "Active"],
    );
    await pickPhoto();
    await userEvent.click(await directionsAnswer("Aspirin", "yes"));
    const fold = await found(() => document.querySelector<HTMLElement>("[data-scan-here]"));
    expect(fold.textContent).toContain("Warfarin");
    expect(fold.querySelector('input[type="checkbox"]')).toBeNull();
    // Nor does it say that it is added.
    expect(fold.querySelector("[data-scan-note]")).toBeNull();
    await userEvent.click(page.getByRole("button", { name: /^Add 1 / }));
    await expect.poll(async () => (await live(device)).map((one) => one.name)).toContain("Aspirin");
    expect([await stopsOf(device, "Lisinopril"), await stopsOf(device, "Warfarin")]).toEqual(was);
  });

  test("two lines that stop one medicine stop it once, on the day the second prints", async () => {
    const device = await open({
      fixtures: [
        world(),
        fx.medication({
          name: "Warfarin",
          strength: null,
          startedOn: "2019-01-05",
          schedule: { type: "unknown" },
        }),
      ],
    });
    await userEvent.click(scanButton());
    capture.still = statesOf(
      ["Warfarin", "5 mg", "Discontinued"],
      ["Warfarin", "10 mg", "Discontinued 03/02/2020"],
    );
    await pickPhoto();
    await yesTo("Warfarin");
    await expect.poll(() => page.getByRole("checkbox", { name: /^Stop Warfarin/ }).elements().length).toBe(1);
    await yesTo("Warfarin");
    await userEvent.click(page.getByRole("button", { name: "Stop 1", exact: true }));
    await expect
      .poll(() => stopsOf(device, "Warfarin"))
      .toMatchObject([{ status: "discontinued", stopped_on: "2020-03-02" }]);
  });

  test("a stopped line that may mean either of two asks which, and stops the one picked", async () => {
    const other = fx.medication({
      name: "Lisinopril",
      strength: "40 mg",
      directions: "1 at night",
      schedule: { type: "unknown" },
    });
    const device = await open({ fixtures: [world(), other] });
    await userEvent.click(scanButton());
    capture.still = statesOf(["Lisinopril", "20 mg", "Discontinued"], ["Aspirin", "81 mg", "Active"]);
    await pickPhoto();
    const which = await found(() => document.querySelector<HTMLElement>('[data-scan-ask$="-which"]'));
    // Nothing is stopped before it is known which.
    expect(document.querySelector('[data-scan-act="stop"]')).toBeNull();
    await userEvent.click(page.elementLocator(which).getByRole("button", { name: /40\smg.*at night/ }));
    const card = await found(() => document.querySelector<HTMLElement>('[data-scan-act="stop"]'));
    expect(card.textContent).toMatch(/20\smg.*40\smg/);
    await yesTo("Lisinopril");
    await userEvent.click(await directionsAnswer("Aspirin", "yes"));
    await userEvent.click(page.getByRole("button", { name: "Add 1, stop 1" }));
    await expect
      .poll(async () =>
        (await stopsOf(device, "Lisinopril")).map(({ id, status }) => [id === other.id, status]).sort(),
      )
      .toEqual([
        [false, "current"],
        [true, "discontinued"],
      ]);
  });

  test("a line on hold stands in sight with nothing to tick, and neither stops nor adds", async () => {
    const device = await open();
    const was = await stopsOf(device, "Lisinopril");
    await userEvent.click(scanButton());
    capture.still = statesOf(["Lisinopril", "10 mg", "On hold"], ["Aspirin", "81 mg", "Active"]);
    await pickPhoto();
    await userEvent.click(await directionsAnswer("Aspirin", "yes"));
    const line = await found(() =>
      document.querySelector<HTMLElement>("[data-scan-part=stays] [data-scan-row]"),
    );
    expect(line.textContent).toContain("Lisinopril");
    expect(line.querySelector("input, [data-scan-as], [data-scan-yes]")).toBeNull();
    expect(line.closest("details")).toBeNull();
    await userEvent.click(page.getByRole("button", { name: /^Add 1 / }));
    await expect.poll(async () => (await live(device)).map((one) => one.name)).toContain("Aspirin");
    expect(await stopsOf(device, "Lisinopril")).toEqual(was);
  });

  test("a row's directions corrected to ones whose times are only near wait for a look", async () => {
    await open();
    await userEvent.click(scanButton());
    capture.still = listOf(
      ["Ibuprofen", "200 mg", "Take 1 tablet by mouth daily"],
      ["Aspirin", "81 mg", "Take 1 tablet by mouth daily"],
    );
    await pickPhoto();
    const row = () =>
      [...document.querySelectorAll<HTMLElement>("[data-scan-review] [data-scan-row]")].find((one) =>
        one.querySelector('[data-scan-value="name"]')?.textContent?.includes("Ibuprofen"),
      );
    await expect.poll(() => row()?.getAttribute("data-scan-row")).toBe("ticked");
    await userEvent.click(
      await found(() => row()?.querySelector<HTMLElement>('[data-scan-value="directions"]')),
    );
    const box = await found(() => document.querySelector<HTMLElement>('[data-scan-box="directions"]'));
    await userEvent.fill(box, "Take 1 tablet every 4 hours for pain");
    // Another row is opened, with no Done here: nobody has said the times are right. The tick, for the name and
    // strength, stays.
    await userEvent.click(await found(() => document.querySelector<HTMLElement>('[data-scan-value="name"]')));
    await found(() => row()?.querySelector("[data-scan-ask]"));
    expect(row()?.getAttribute("data-scan-row")).toBe("ticked");
    expect(row()?.querySelector("[data-scan-said-right]")).toBeNull();
  });

  test("a tick stands for name and strength: directions are saved, with their schedule, only once said right", async () => {
    const device = await open();
    await userEvent.click(scanButton());
    capture.still = listOf(
      ["Carvedilol", "25 mg", "Take 1 tablet by mouth twice daily"],
      ["Aspirin", "81 mg", "Take 1 tablet by mouth daily"],
      // Its own words disagree: a mark, and a question of its own.
      ["Warfarin", "5 mg", "Take 1 tablet daily, once a week"],
    );
    await pickPhoto();
    await expect.poll(() => reviewRows().map(([tick]) => tick)).toEqual(["ticked", "ticked", "ticked"]);
    // The marked one is to check; the two to say at once stand under their rows, outside the count.
    expect(document.querySelector("[data-scan-need-look]")?.textContent).toMatch(/^1 /);
    await userEvent.click(await sayAll());
    // Said once for both, beside its Undo: no row says it again.
    await expect.poll(async () => (await sayAll()).dataset.scanSayAll).toBe("off");
    expect(document.querySelector("[data-scan-said-right]")).toBeNull();
    expect(lineOf("Warfarin")?.querySelector("[data-scan-ask]")).not.toBeNull();

    await userEvent.click(page.getByRole("button", { name: /^Add 2 / }));
    await expect
      .poll(() => storedAs(device, "Carvedilol"))
      .toEqual([["25 mg", "Take 1 tablet by mouth twice daily", "scheduled"]]);
    expect(await storedAs(device, "Aspirin")).toEqual([
      ["81 mg", "Take 1 tablet by mouth daily", "scheduled"],
    ]);
    // Nobody answered its card: left out, though it opened ticked.
    expect(await storedAs(device, "Warfarin")).toEqual([]);
    const toast = await found(() => document.querySelector<HTMLElement>("[data-medications-scanned]"));
    expect(toast.textContent).toContain("1 not added");
    await userEvent.click(page.elementLocator(toast).getByRole("button", { name: "Undo" }));
    await expect.poll(() => live(device)).toEqual([]);
  });

  test("the one tap for all is taken back by another; the rows it covers ask nothing, and Fix it opens one at its directions", async () => {
    const device = await open();
    await userEvent.click(scanButton());
    capture.still = listOf(
      ["Carvedilol", "25 mg", "Take 1 tablet by mouth twice daily"],
      ["Aspirin", "81 mg", "Take 1 tablet by mouth daily"],
    );
    await pickPhoto();
    await userEvent.click(await sayAll());
    // Said once for both, beside its Undo: no row says it again.
    await expect.poll(async () => (await sayAll()).dataset.scanSayAll).toBe("off");
    expect(document.querySelector("[data-scan-said-right]")).toBeNull();
    await userEvent.click(await sayAll());
    await expect.poll(async () => (await sayAll()).dataset.scanSayAll).toBe("on");
    // Their piece, and one quiet way to change them: no question each.
    expect(document.querySelectorAll("[data-scan-shared-piece]")).toHaveLength(2);
    expect(document.querySelector("[data-scan-ask]")).toBeNull();
    await userEvent.click(
      await found(() => lineOf("Aspirin")?.querySelector<HTMLElement>("[data-scan-fix]")),
    );
    const box = await found(() => document.querySelector<HTMLElement>('[data-scan-box="directions"]'));
    await userEvent.fill(box, "Take 2 tablets every morning");
    await userEvent.click(await found(() => document.querySelector<HTMLElement>("[data-scan-done]")));
    await found(() => lineOf("Aspirin")?.querySelector("[data-scan-said-right]"));
    await userEvent.click(page.getByRole("button", { name: /^Add 2 / }));
    await expect
      .poll(() => storedAs(device, "Aspirin"))
      .toEqual([["81 mg", "Take 2 tablets every morning", "scheduled"]]);
    expect(await storedAs(device, "Carvedilol")).toEqual([["25 mg", null, "unknown"]]);
  });

  test("an update left out and asked again asks its directions next on the same card, with a way to leave it out; not said right, the medicine's own stand", async () => {
    const device = await open();
    const [was] = read(await lisinoprils(device));
    await userEvent.click(scanButton());
    capture.still = listOf(["Lisinopril", "20 mg", "Take 1 tablet by mouth twice daily"]);
    capture.still.lines = [
      ...capture.still.lines,
      { text: "Aspirin 81 mg tablet\t81 mg\tTake 1 tablet by mouth daily\tActive" },
    ];
    await pickPhoto();
    await userEvent.click(await directionsAnswer("Aspirin", "yes"));
    const press = async (selector: string) =>
      userEvent.click(page.elementLocator(await found(() => document.querySelector<HTMLElement>(selector))));
    await press("[data-scan-now] [data-scan-leave-out]");
    await press("[data-scan-part=checked] [data-scan-reopen]");
    await press("[data-scan-asks-anew] [data-scan-yes]");
    await expect
      .poll(() => document.activeElement?.matches("[data-scan-asks-anew] [data-scan-ask$=-directions] h3"))
      .toBe(true);
    expect(document.querySelector("[data-scan-asks-anew] [data-scan-leave-out]")).not.toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Add 1, update 1" }));
    await expect.poll(async () => (await lisinoprils(device)).map((one) => one.strength)).toEqual(["20 mg"]);
    const [now] = read(await lisinoprils(device));
    expect(now).toEqual({ ...was, strength: "20 mg" });
  });

  test("directions put right by hand tick such an update as a Yes does, and are what is written", async () => {
    const device = await open();
    await userEvent.click(scanButton());
    capture.still = listOf(
      ["Lisinopril", "10 mg", "Take 1 tablet by mouth twice daily"],
      ["Aspirin", "81 mg", "Take 1 tablet by mouth daily"],
    );
    await pickPhoto();
    await userEvent.click(await directionsAnswer("Aspirin", "yes"));
    const other = await found(() => updateRows()[0]?.querySelector<HTMLElement>("[data-scan-fix]"));
    await userEvent.click(page.elementLocator(other));
    const box = await found(() => document.querySelector<HTMLElement>('[data-scan-box="directions"]'));
    await userEvent.fill(page.elementLocator(box), "Take 2 tablets by mouth twice daily");
    await userEvent.click(page.elementLocator(await found(() => document.querySelector("[data-scan-done]"))));
    await expect.element(page.getByRole("checkbox", { name: /^Update Lisinopril/ })).toBeChecked();
    await userEvent.click(page.elementLocator(await found(() => document.querySelector("[data-scan-save]"))));
    await expect
      .poll(async () => (await lisinoprils(device)).map((one) => one.directions))
      .toEqual(["Take 2 tablets by mouth twice daily"]);
  });

  test("the one tap for all never says right what no card has shown: two updates of directions are asked one by one", async () => {
    const device = await open();
    const was = await lisinoprils(device);
    await userEvent.click(scanButton());
    capture.still = listOf(
      ["Lisinopril", "10 mg", "Take 1 tablet by mouth twice daily"],
      ["Metformin", "500 mg", "Take 1 tablet by mouth once daily"],
      ["Aspirin", "81 mg", "Take 1 tablet by mouth daily"],
      ["Carvedilol", "25 mg", "Take 1 tablet by mouth twice daily"],
    );
    await pickPhoto();
    await userEvent.click(await directionsAnswer("Lisinopril", "yes"));
    await userEvent.click(await sayAll());
    await expect.element(page.getByRole("button", { name: "Add 2, update 1" })).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Add 2, update 1" }));
    await expect
      .poll(async () => (await lisinoprils(device)).map((one) => one.directions))
      .not.toEqual(was.map((one) => one.directions));
    expect((await saved(device, "Metformin")).map((one) => one.directions)).not.toContain(
      "Take 1 tablet by mouth once daily",
    );
  });

  test("a name on no list never ticks by itself: it is asked, over its line, with a way to leave it out", async () => {
    const device = await open();
    await userEvent.click(scanButton());
    await userEvent.click(page.getByRole("button", { name: "Paste text" }));
    const box = await found(() => document.querySelector<HTMLTextAreaElement>("[data-scan-paste]"));
    await pasteText(
      "Aspirin 81 mg - 1 tablet daily\nZorbexatine 10 mg - 1 tablet daily\nWarfarin 5 mg - 1 tablet daily",
      box,
    );
    const ask = await found(() =>
      document.querySelector<HTMLElement>('[data-scan-part="to-check"] [data-scan-ask$="-name"]'),
    );
    expect(ask.textContent).toContain("Zorbexatine 10 mg");
    expect(ask.querySelector("[data-scan-leave-out]")).not.toBeNull();
    expect(ask.querySelector("[data-scan-answer]")?.textContent).toBe("Zorbexatine");
    await userEvent.click(page.getByRole("button", { name: /^Add 2 / }));
    await expect.poll(async () => (await live(device)).length).toBe(2);
    expect(await saved(device, "Zorbexatine")).toEqual([]);
    // What was left out is said with what was added.
    const toast = await found(() => document.querySelector<HTMLElement>("[data-medications-scanned]"));
    expect(toast.textContent).toContain("1 not added");
  });

  test("with two of its name in the group, a row is no update: it stands as one the group has, as before", async () => {
    await open({
      fixtures: [
        world(),
        fx.medication({ name: "Lisinopril", strength: "40 mg", schedule: { type: "asNeeded" } }),
      ],
    });
    await userEvent.click(scanButton());
    capture.still = listOf(
      ["Lisinopril", "20 mg", "Take 1 tablet by mouth twice daily"],
      ["Aspirin", "81 mg", "Take 1 tablet by mouth daily"],
    );
    await pickPhoto();
    await userEvent.click(await directionsAnswer("Aspirin", "yes"));
    await expect.poll(reviewRows).toContainEqual(["unticked", "here"]);
    // Which of the two it is nobody can tell: it stays in sight.
    expect(lineOf("Lisinopril")?.closest<HTMLElement>("[data-scan-part]")?.dataset.scanPart).toBe("to-check");
    expect(updateRows()).toEqual([]);
    expect(document.querySelector("[data-scan-update]")).toBeNull();
  });

  const review = async () =>
    page.elementLocator(await found(() => document.querySelector<HTMLElement>("[data-scan-review]")));
  const readAs = async (kind: string) => {
    await userEvent.click((await review()).getByRole("button", { name: /^Read (as|it another way)/ }));
    await userEvent.click(
      await found(() => page.getByRole("menuitemradio", { name: kind, exact: true }).query()),
    );
  };

  // m405 (b): "Read as" opened the other check from the page again, and what the person had done here was gone.
  test("Read as another way, with rows ticked here: Cancel there asks, for they would go with it, and back here they are kept", async () => {
    await open();
    await userEvent.click(scanButton());
    capture.still = { lines: [...TABLE.lines], barcodes: [], pages: 1, pagesRead: 1 };
    await pickPhoto();
    await expect.poll(() => reviewRows().length).toBe(3);
    const cancel = async () =>
      userEvent.click((await review()).getByRole("button", { name: "Cancel", exact: true }));
    await openOthers();
    await userEvent.click(page.getByRole("checkbox", { name: /^Add Warfarin 5 mg/ }));
    await expect.poll(() => reviewRows()[2]?.[0]).toBe("ticked");
    await readAs("Medicine label");
    await expect.poll(() => reviewRows().length).toBe(1);
    await cancel();
    await expect.element(page.getByRole("button", { name: "Leave" })).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Keep checking" }));
    await readAs("Medication list");
    // Ticked by hand, the stopped one is asked its directions; the one to update waits behind its card.
    await expect.poll(() => reviewRows().map(([ticked]) => ticked)).toEqual(["ticked", "ticked"]);
    expect(document.querySelector("[data-scan-at]")?.textContent).toBe("1 of 2");
    // Left now, there is something to lose: Cancel asks.
    await cancel();
    await expect.element(page.getByRole("button", { name: "Leave" })).toBeVisible();
  });

  test("Read as a label of a medicine here with nothing new on it: its Log a dose leaves the list's rows waiting in Jot", async () => {
    onTestFinished(dropWaitingScans);
    const device = await open();
    await userEvent.click(scanButton());
    const lines = ["Lisinopril 10 mg", "Aspirin 81 mg", "Warfarin 5 mg"].map((text) => ({ text }));
    capture.still = { ...inPlace({ lines }), pages: 1, pagesRead: 1 };
    await pickPhoto();
    await readAs("Medication list");
    const aspirin = await found(() => page.getByRole("checkbox", { name: /^Add Aspirin 81 mg/ }).query());
    await userEvent.click(aspirin);
    const ticked = (await review()).getByRole("checkbox", { name: /^Add Aspirin 81 mg/ }).element();
    const was = (ticked as HTMLInputElement).checked;
    await readAs("Medicine label");
    await userEvent.click(await found(() => document.querySelector("[data-scan-foot] [data-log-dose]")));
    await expect.poll(() => device.location()).toContain("/list/dose?medication=");
    const [line, ...more] = scansNow();
    expect(more).toHaveLength(0);
    expect(line?.as).toBe("medicationList");
    expect(line?.kept?.medicationList?.find(({ values }) => values.name === "Aspirin")?.ticked).toBe(was);
  });

  test("from a typed-in form: Read as a label, with rows ticked, opens the label's check and doesn't fill the form over them; the list saved, the form is left open as typed", async () => {
    const device = await open();
    await userEvent.fill(await found(() => field("dose")), "1 tablet");
    await userEvent.click(scanButton());
    capture.still = { lines: [...TABLE.lines], barcodes: [], pages: 1, pagesRead: 1 };
    await pickPhoto();
    const aspirin = () => found(() => page.getByRole("checkbox", { name: /^Add Aspirin 81 mg/ }).query());
    await userEvent.click(await aspirin());
    await readAs("Medicine label");
    await expect.poll(() => reviewRows().length).toBe(1);
    expect(document.querySelector("[data-scan-review]")).not.toBeNull();
    await readAs("Medication list");
    // The first tap took its tick off, and that was kept.
    await userEvent.click(await aspirin());
    await userEvent.click(await found(() => page.getByRole("button", { name: /^Add 1 / }).query()));
    await expect.poll(async () => (await live(device)).length).toBe(1);
    await waitUntil(() => !document.querySelector("[data-scan-review]"), "the review closed");
    expect(field("dose")?.value).toBe("1 tablet");
    expect(field("name")?.value).toBe("");
  });

  test("can be pasted on the phone too: the camera stops, and the same rows come", async () => {
    await open();
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    await userEvent.click(page.getByRole("button", { name: "Paste text" }));
    await expect.poll(() => capture.running).toBe(false);
    // Nothing is read yet: a file is the way on, and there is no Done.
    expect(document.querySelector("[data-scan-primary]")?.getAttribute("data-scan-way")).toBe("choose");
    // The phone's own Paste on the sheet's one line: read at once.
    const box = await found(() => document.querySelector<HTMLTextAreaElement>("[data-scan-paste]"));
    await pasteText(TABLE.lines.map((line) => line.text).join("\n"), box);
    await expect.poll(reviewRows).toEqual([["ticked"], ["unticked"], ["unticked", "stopped"]]);
  });

  test("a row at rest says the word the page printed for its name, the time its directions propose, and the type guessed from its name alone, which is saved; a bare row has none", async () => {
    const device = await open();
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    await userEvent.click(page.getByRole("button", { name: "Paste text" }));
    const box = await found(() => document.querySelector<HTMLTextAreaElement>("[data-scan-paste]"));
    // Omeprazole and ibuprofen are sold both ways: their names alone say no type, and nor does the page.
    await pasteText(
      [
        "Carvedilol 25 mg tablet - take 1 tablet daily",
        "Ibuprofen 200 mg tablet - take 1 tablet daily",
        "Melatonin 3 mg tablet - take 1 tablet daily",
        "Amlodipino 10 mg - 1 tablet daily",
        "Atorvastatin 40 mg - 1 tablet daily",
      ].join("\n"),
      box,
    );
    await expect.poll(() => reviewRows().length).toBe(5);
    // The rows stand in the order they are looked at, so each is found by its name.
    const under = (name: string, key: string) =>
      lineOf(name)?.querySelector(
        `[data-scan-row-field="${key}"] [data-scan-under], [data-scan-value="${key}"] [data-scan-under]`,
      )?.textContent ?? null;
    // The listed name is what is added; the page's own word stands with it, and with no name printed as listed.
    expect(lineOf("Amlodipine")?.getAttribute("data-scan-row")).toBe("ticked");
    expect(lineOf("Atorvastatin")?.getAttribute("data-scan-row")).toBe("ticked");
    expect(lineOf("Amlodipine")?.querySelector('[data-scan-value="name"]')?.textContent).toContain(
      "Amlodipine",
    );
    expect(under("Amlodipine", "name")).toContain("Amlodipino");
    // A name printed as listed has no such word under it: only the type its name alone tells.
    expect(under("Atorvastatin", "name")).not.toContain("Atorvastatin");
    // Added without being opened, so the time it will be given at is said here.
    expect(under("Amlodipine", "directions")).toBeTruthy();
    const underName = () =>
      Object.fromEntries(
        [...document.querySelectorAll("[data-scan-review] [data-scan-row]")].map((row) => [
          row.querySelector('[data-scan-value="name"]')?.firstChild?.textContent ?? "",
          row.querySelector(
            '[data-scan-row-field="name"] [data-scan-under], [data-scan-value="name"] [data-scan-under]',
          )?.textContent
            ? "said"
            : "none",
        ]),
      );
    // Which type each says is in what is saved, below.
    expect(underName()).toMatchObject({ Carvedilol: "said", Ibuprofen: "none", Melatonin: "said" });

    for (const name of ["Carvedilol 25 mg", "Ibuprofen 200 mg", "Melatonin 3 mg"]) {
      const tick = await found(() =>
        page.getByRole("checkbox", { name: new RegExp(`^Add ${name}`) }).query(),
      );
      if (!(tick as HTMLInputElement).checked) await userEvent.click(tick);
    }
    await userEvent.click(page.getByRole("button", { name: /^Add 5 / }));
    await expect
      .poll(() =>
        device.query<{ name: string; type: string | null }>(
          "SELECT name, type FROM medication WHERE deleted_at IS NULL AND name IN ('Carvedilol', 'Ibuprofen', 'Melatonin') ORDER BY name",
          [],
        ),
      )
      .toEqual([
        { name: "Carvedilol", type: "prescription" },
        { name: "Ibuprofen", type: null },
        { name: "Melatonin", type: "supplement" },
      ]);
  });

  test("lines of the list that gave no row are offered under the rows: one with only a strength opens at its name, one with only a name is a tap; they are added with the rest and taken back by the one Undo", async () => {
    const device = await open();
    const added = () =>
      device.query(
        "SELECT name, json_extract(ingredients, '$.lines[0].strength') AS strength FROM medication WHERE name IN ('Gabapentin', 'Zorblatine') AND deleted_at IS NULL ORDER BY name",
        [],
      );
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    await userEvent.click(page.getByRole("button", { name: "Paste text" }));
    const box = await found(() => document.querySelector<HTMLTextAreaElement>("[data-scan-paste]"));
    await pasteText(
      // Over the rows: under one, it would read on from that row's directions.
      ["the little white one 25 mg", ...TYPED_LIST, "also gabapentin"].join("\n"),
      box,
    );
    const part = await found(() => document.querySelector<HTMLElement>('[data-scan-part="others"]'));
    await openOthers();
    const lines = () => [...part.querySelectorAll<HTMLElement>('[data-scan-row="unticked"]')];
    expect(lines()).toHaveLength(2);
    const [unnamed, gabapentin] = lines();
    expect(gabapentin?.querySelector("[data-scan-source]")?.textContent).toContain("also gabapentin");
    // It can't be added while nobody has said what it is: the tap opens the name's own box.
    expect(unnamed?.querySelector<HTMLInputElement>('input[type="checkbox"]')?.disabled).toBe(true);
    const ticked = () => reviewRows().filter(([tick]) => tick === "ticked").length;
    const before = ticked();
    await userEvent.click(
      page.elementLocator(await found(() => unnamed)).getByRole("button", { name: /Add/ }),
    );
    await userEvent.fill(
      await found(() => part.querySelector<HTMLInputElement>('input:not([type="checkbox"])')),
      "Zorblatine",
    );
    await userEvent.click(page.elementLocator(part).getByRole("button", { name: "Done", exact: true }));
    // Named and looked at, it is ticked.
    await expect.poll(ticked).toBe(before + 1);
    await userEvent.click(page.elementLocator(part).getByRole("checkbox", { name: /^Add Gabapentin/ }));
    await userEvent.click(await found(() => page.getByRole("button", { name: /^Add \d+ / }).query()));
    await expect.poll(added).toEqual([
      { name: "Gabapentin", strength: null },
      { name: "Zorblatine", strength: "25 mg" },
    ]);
    await userEvent.click(page.getByRole("button", { name: "Undo" }));
    await expect.poll(added).toEqual([]);
  });

  test("seen by the camera is named a list or report, for a photo, and fills nothing", async () => {
    await open();
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    await expect
      .poll(
        () => (capture.show({ lines: PORTAL.lines }), !!document.querySelector('[data-scan-kind="page"]')),
      )
      .toBe(true);
    expect(page.getByRole("button", { name: "Done" }).query()).toBeNull();
    await expect.element(page.getByRole("button", { name: "Take Photo" })).toBeEnabled();
  });
});

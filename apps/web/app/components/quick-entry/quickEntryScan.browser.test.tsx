import type { DeviceOptions } from "../../../test/device";

import { SCAN_LABELS } from "@caretook/data/scan-labels";
import { MEDICATION_PAGES, OTHER_PAGES } from "@caretook/data/scan-pages";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { closeQuickEntry, openQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { clearUndo } from "~/lib/medications/passUndo";
import { heldScan } from "~/lib/scan/scanHandover";
import { dropWaitingScans } from "~/lib/scan/waitingScans";
import { FORM, field, LIST, MEDICATION_ROUTES, world } from "~/routes/app/groups/medications/medicationWorld";
import { renderWithDevice } from "../../../test/device";
import { TEST_GROUP } from "../../../test/fixtures";
import { found, waitUntil } from "../../../test/found";
import { PROBE } from "../../../test/probe";
import { capture, onPhone } from "../../../test/standInCapture";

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

// Jot's Scan button: whatever is scanned shows as one card, read the likeliest
// way, and nothing is written before its own Save. What each label and page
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
    route: MEDICATION_ROUTES,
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
const scanButton = () => page.getByRole("button", { name: "Scan a label, a list or a page" });
const card = () => document.querySelector<HTMLElement>("[data-quick-scan]");
const cardSays = () => [
  card()?.dataset.quickScan,
  // A strength's number and unit are kept on one line by a space that doesn't break.
  card()
    ?.querySelector("[data-quick-title]")
    ?.textContent?.replace(/\u00a0/g, " "),
];
const inCard = (name: string) => page.elementLocator(card()!).getByRole("button", { name, exact: true });
/** A photo of these lines, picked on the scan's screen. */
const scanPhoto = async (lines: readonly { text: string }[]) => {
  await userEvent.click(scanButton());
  capture.still = { lines: [...lines], barcodes: [], pages: 1, pagesRead: 1 };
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
/** Everything the browser keeps beyond memory, and the page's history state. */
const kept = () => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, history.state]);

beforeEach(() => capture.reset());
afterEach(() => {
  clearUndo();
  closeQuickEntry();
  dropWaitingScans();
});

describe("Jot's scan", () => {
  test("a label shows as its own card, and Open fills the Add medication form from memory alone", async () => {
    const device = await open();
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    await expect
      .poll(() => (capture.show(LABEL), document.querySelectorAll('[data-scan-field="read"]').length))
      .toBe(9);
    await userEvent.click(page.getByRole("button", { name: "Done" }));
    await expect.poll(cardSays).toEqual(["medicationLabel", "Lisinopril 10 mg"]);
    const medications = () => device.query("SELECT id FROM medication WHERE name = 'Lisinopril'", []);
    const before = (await medications()).length;

    await userEvent.click(inCard("Open"));
    await expect.poll(() => device.location()).toBe(`${LIST}/new`);
    await expect.poll(() => field("name")?.value).toBe("Lisinopril");
    expect(field("strength")?.value).toBe("10 mg");
    expect(FORM()?.querySelector('[data-scanned] [name="name"]')).not.toBeNull();
    // Held nowhere once the form is up: not in history, not in storage, and a second Add medication starts empty.
    expect(heldScan()).toBeNull();
    expect(kept()).not.toMatch(/lisinopril/i);
    expect((await medications()).length).toBe(before);
  });

  test("a line typed while the scan's card waits keeps Jot open when the list is saved", async () => {
    const device = await open();
    await scanPhoto(TABLE.lines);
    await expect.poll(cardSays).toEqual(["medicationList", "3 medications found"]);
    const box = await found(() => sheet().element().querySelector("textarea"));
    await userEvent.fill(page.elementLocator(box), "walked to the park");
    await userEvent.click(inCard("Check and save"));
    await userEvent.click(
      await found(() => page.getByRole("checkbox", { name: /^Add Aspirin 81 mg/ }).query()),
    );
    await userEvent.click(await found(() => page.getByRole("button", { name: /^Add 1 / }).query()));
    await expect
      .poll(async () => (await device.query("SELECT id FROM medication WHERE name = 'Aspirin'", [])).length)
      .toBe(1);
    await waitUntil(() => !document.querySelector("[data-scan-review]"), "the review closed");
    expect(sheet().element().querySelector("textarea")?.value).toBe("walked to the park");
  });

  test("a medication list is checked and saved from Jot, with one Undo", async () => {
    const device = await open();
    const aspirin = () =>
      device.query("SELECT id FROM medication WHERE name = 'Aspirin' AND deleted_at IS NULL", []);
    await scanPhoto(TABLE.lines);
    await expect.poll(cardSays).toEqual(["medicationList", "3 medications found"]);
    expect(await aspirin()).toHaveLength(0);

    await userEvent.click(inCard("Check and save"));
    await userEvent.click(
      await found(() => page.getByRole("checkbox", { name: /^Add Aspirin 81 mg/ }).query()),
    );
    await userEvent.click(await found(() => page.getByRole("button", { name: /^Add 1 / }).query()));
    await expect.poll(async () => (await aspirin()).length).toBe(1);
    await waitUntil(() => !document.querySelector("[role=dialog]"), "Jot closed");

    const toast = await found(() => document.querySelector<HTMLElement>("[data-medications-scanned]"));
    await userEvent.click(page.elementLocator(toast).getByRole("button", { name: "Undo" }));
    await expect.poll(async () => (await aspirin()).length).toBe(0);
  });

  test("a page that reads two ways shows the likelier, with the other a tap away", async () => {
    await open();
    await scanPhoto([...TABLE.lines, { text: "" }, ...TEAM]);
    await expect.poll(() => card()?.dataset.quickScan).toBeTruthy();
    const [first, other] =
      card()!.dataset.quickScan === "contacts"
        ? (["contacts", "medicationList"] as const)
        : (["medicationList", "contacts"] as const);
    const as = { contacts: "Read it as contacts", medicationList: "Read it as a medication list" };
    await userEvent.click(inCard(as[other]));
    await expect.poll(() => card()?.dataset.quickScan).toBe(other);
    await userEvent.click(inCard(as[first]));
    await expect.poll(() => card()?.dataset.quickScan).toBe(first);
  });

  test("opening one label keeps the other scans' cards: Jot shows them when it opens again", async () => {
    await open();
    const cards = () =>
      [...document.querySelectorAll<HTMLElement>("[data-quick-scan]")].map((one) => one.dataset.quickScan);
    await scanPhoto(TABLE.lines);
    await expect.poll(cards).toEqual(["medicationList"]);
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    await expect
      .poll(() => (capture.show(LABEL), document.querySelectorAll('[data-scan-field="read"]').length))
      .toBe(9);
    await userEvent.click(page.getByRole("button", { name: "Done" }));
    await expect.poll(cards).toEqual(["medicationList", "medicationLabel"]);
    const label = await found(() =>
      document.querySelector<HTMLElement>('[data-quick-scan="medicationLabel"]'),
    );
    await userEvent.click(page.elementLocator(label).getByRole("button", { name: "Open", exact: true }));
    // Jot closed for the Add medication sheet, which has the label.
    await expect.poll(() => field("name")?.value).toBe("Lisinopril");
    await expect.poll(cards).toEqual([]);
    // The list still waits, and the label that was opened does not.
    openQuickEntry();
    await expect.element(sheet()).toBeVisible();
    await expect.poll(cards).toEqual(["medicationList"]);
  });

  test("a removed card stays removed when Jot closes inside its Undo's time", async () => {
    await open();
    await scanPhoto(TABLE.lines);
    await expect.poll(() => card()?.dataset.quickScan).toBe("medicationList");
    await userEvent.click(inCard("Remove the scan"));
    await found(() => document.querySelector<HTMLElement>("[data-quick-scan-removed]"));
    closeQuickEntry();
    await waitUntil(() => !document.querySelector("[data-quick-scan-removed]"));
    openQuickEntry();
    await expect.element(sheet()).toBeVisible();
    await expect.element(scanButton()).toBeVisible();
    expect(card()).toBeNull();
    expect(document.querySelector("[data-quick-scan-removed]")).toBeNull();
  });

  test("Scan is always there: a second scan keeps the first's card, and words in the box", async () => {
    await open();
    const cards = () =>
      [...document.querySelectorAll<HTMLElement>("[data-quick-scan]")].map((one) => one.dataset.quickScan);
    await scanPhoto(TABLE.lines);
    await expect.poll(cards).toEqual(["medicationList"]);
    // With a card waiting, one more thing is scanned.
    await expect.element(scanButton()).toBeVisible();
    await scanPhoto(TEAM);
    await expect.poll(cards).toEqual(["medicationList", "contacts"]);
    // The first made a note: its words are in the box, the other card waits, and Scan is still there.
    await userEvent.click(inCard("Make it a note"));
    await expect.poll(() => (box().element() as HTMLTextAreaElement).value).toContain("Aspirin");
    expect(cards()).toEqual(["contacts"]);
    await expect.element(scanButton()).toBeVisible();
    // And a third, made a note at once, is added to the words there.
    await scanPhoto(TEAM);
    await expect.poll(cards).toEqual(["contacts", "contacts"]);
    const second = await found(() => document.querySelectorAll<HTMLElement>("[data-quick-scan]")[1]);
    await userEvent.click(
      page.elementLocator(second).getByRole("button", { name: "Make it a note", exact: true }),
    );
    await expect
      .poll(() => (box().element() as HTMLTextAreaElement).value)
      .toMatch(/Aspirin[\s\S]*Robin Placeholder/);
    expect(cards()).toEqual(["contacts"]);
  });

  test("a care team page is its own card, and Make it a note puts its words in the box", async () => {
    await open();
    await scanPhoto(TEAM);
    await expect.poll(cardSays).toEqual(["contacts", "2 contacts found"]);
    await userEvent.click(inCard("Make it a note"));
    await expect
      .poll(() => (box().element() as HTMLTextAreaElement).value)
      .toContain("Robin Placeholder, PA-C");
    expect(card()).toBeNull();
  });

  test("a removed card comes back on Undo, as it was, with no second scan", async () => {
    await open();
    await scanPhoto(TEAM);
    await expect.poll(cardSays).toEqual(["contacts", "2 contacts found"]);
    await userEvent.click(inCard("Remove the scan"));
    await expect.poll(card).toBeNull();
    const line = await found(() => document.querySelector<HTMLElement>("[data-quick-scan-removed]"));
    expect(line.textContent).toContain("Scan removed");
    // The X is gone with the card: the focus is on Undo, which says what it undoes, and then on the card.
    const undo = page.elementLocator(line).getByRole("button", { name: "Undo" });
    await expect.poll(() => document.activeElement).toBe(undo.element());
    await expect.element(undo).toHaveAccessibleDescription("Scan removed");
    await userEvent.click(undo);
    await expect.poll(cardSays).toEqual(["contacts", "2 contacts found"]);
    await expect.poll(() => document.activeElement).toBe(card()?.querySelector("[data-quick-scan-go]"));
    expect(document.querySelector("[data-quick-scan-removed]")).toBeNull();
    expect(kept()).not.toMatch(/placeholder/i);
  });

  test("plain words become one note that can be changed, and no recent line", async () => {
    const device = await open();
    const kinds = async () =>
      (await device.query<{ kind: string }>("SELECT kind FROM timeline_entry WHERE deleted_at IS NULL", []))
        .map(({ kind }) => kind)
        .sort();
    const before = await kinds();
    await scanPhoto(WORDS.lines);
    const value = () => (box().element() as HTMLTextAreaElement).value;
    await expect.poll(value).toContain("Come back in six weeks.");
    expect(card()).toBeNull();
    // Words with a time and a medicine's name in them, read as nothing but a note.
    const changed = `${value()}\nLisinopril at 8am`;
    await userEvent.fill(box(), changed);
    expect(document.querySelector("[data-quick-card]")).toBeNull();
    expect(await kinds()).toEqual(before);

    await userEvent.click(sheet().getByRole("button", { name: "Save", exact: true }));
    // One entry, a note: the medicine and the time in it logged no dose.
    await expect.poll(kinds).toEqual([...before, "note"].sort());
    expect(kept()).not.toMatch(/six weeks/);
  });

  test("isn't there for a viewer", async () => {
    await open({ role: "viewer", route: PROBE, url: `/app/groups/${TEST_GROUP.id}/contacts`, fixtures: [] });
    await expect.element(box()).toBeVisible();
    await expect.poll(() => capture.starts).toBe(0);
    expect(scanButton().query()).toBeNull();
  });
});

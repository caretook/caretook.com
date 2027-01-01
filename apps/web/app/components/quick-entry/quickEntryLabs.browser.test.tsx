import type { PagesToSort } from "~/lib/paperwork/pagesSorted";

import { LAB_PAGES } from "@caretook/data/scan-lab-pages";
import { OTHER_PAGES } from "@caretook/data/scan-pages";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearFlagOverrides, setFlagOverride } from "~/lib/app-shell/flags";
import { clearRecentActions } from "~/lib/app-shell/recentActions";
import { closeQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { forgetDeviceFiles, waiting } from "~/lib/documents/deviceFiles";
import { dropWaitingScans, growScan, scansNow } from "~/lib/scan/waitingScans";
import { LIST, MEDICATION_ROUTES, world } from "~/routes/app/groups/medications/medicationWorld";
import { postedDay, typeDay } from "../../../test/dayField";
import { renderWithDevice } from "../../../test/device";
import { TEST_USER } from "../../../test/fixtures";
import { found, waitUntil } from "../../../test/found";
import { madeUpLabPdf } from "../../../test/madeUpLabPdf";
import { madeUpPdf } from "../../../test/madeUpPdf";
import { pasteText } from "../../../test/pasteText";

// A long file is sorted here, not in its worker (that is sortPaper's own test): unbuilt, a worker loads every module anew.
vi.mock("~/lib/paperwork/askWorker", () => ({
  askWorker: async (worker: Worker, question: PagesToSort) => {
    worker.terminate();
    return (await import("~/lib/paperwork/pagesSorted")).pagesSorted(question);
  },
}));

// A lab report put into Jot on the website: told from a list, contacts and a note by itself, checked over Jot
// and saved as Lab results entries; anything read as something else; and a file kept while its switch is on. What each
// page reads as is the rules' own tests' (packages/data/src/domain/scan). Every report is made up.

const report = (id: string) => LAB_PAGES.find((one) => one.id === id)!;
const pageText = (id: string) =>
  report(id)
    .lines.map(({ text }) => text)
    .join("\n");
const WORDS = OTHER_PAGES.find((one) => one.id === "Words")!.lines.map(({ text }) => text);

const open = async () => {
  const device = await renderWithDevice({
    route: MEDICATION_ROUTES,
    url: LIST,
    frame: true,
    role: "caretaker",
    fixtures: [world()],
  });
  await userEvent.click(page.getByRole("button", { name: "Jot", exact: true }));
  await expect.element(page.getByRole("dialog", { name: "Jot" })).toBeVisible();
  const entries = (kind: string) =>
    device.query<{ id: string; occurred_at: string; details: string | null; content: string | null }>(
      "SELECT * FROM timeline_entry WHERE kind = ? AND deleted_at IS NULL ORDER BY occurred_at",
      [kind],
    );
  return { device, entries };
};
const paste = async (text: string) =>
  pasteText(text, await found(() => document.querySelector<HTMLTextAreaElement>("[name=quickEntry]")));
const pick = async (pdf: Blob) => {
  const input = await found(() => document.querySelector<HTMLInputElement>("[data-quick-file-input]"));
  const files = new DataTransfer();
  files.items.add(new File([pdf], "report.pdf", { type: "application/pdf" }));
  input.files = files.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
};
const all = () => [...document.querySelectorAll<HTMLElement>("[data-quick-line]")];
const lines = () => all().map((one) => one.dataset.quickLine);
const title = (at = 0) => all()[at]?.querySelector("[data-scan-item-name]")?.textContent;
const inLine = (name: string | RegExp, at = 0) =>
  page.elementLocator(all()[at]!).getByRole("button", { name, exact: typeof name === "string" });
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
const inStep = async (name: string | RegExp) =>
  page.elementLocator(await found(step)).getByRole("button", { name, exact: typeof name === "string" });
const review = () => document.querySelector<HTMLElement>("[data-scan-review]");
const inReview = async (name: string | RegExp) =>
  page.elementLocator(await found(review)).getByRole("button", { name, exact: typeof name === "string" });
const kindsOffered = async () => {
  await found(() => document.querySelector("[role=menuitemradio]"));
  return [...document.querySelectorAll("[role=menuitemradio]")].map((one) => one.textContent.trim());
};
const pickKind = async (kind: string) =>
  userEvent.click(page.getByRole("menuitemradio", { name: kind, exact: true }));
const keepPdf = () => document.querySelector<HTMLInputElement>("[data-keep-document]");
const filesHeld = async () => (await waiting(TEST_USER.id)).length;

beforeEach(async () => {
  setFlagOverride("labScan", true);
  await forgetDeviceFiles();
});
afterEach(async () => {
  clearFlagOverrides();
  clearRecentActions();
  closeQuickEntry();
  dropWaitingScans();
  await forgetDeviceFiles();
});

describe("a file of more pages than are read at first", () => {
  /** A made-up list: a medicine on the first page, and on the 22nd that one at another strength, and a new one. */
  const LISTED: Record<number, string[]> = {
    0: [
      "Current medications",
      "Gabapentin 300 mg capsule - 1 capsule daily",
      "Metformin 500 mg tablet - 1 tablet daily",
    ],
    21: [
      "Current medications",
      "Amlodipine 5 mg tablet - 1 tablet daily",
      "Senna 8.6 mg tablet - 1 tablet daily",
    ],
  };
  const list = () =>
    madeUpPdf(
      Array.from({ length: 22 }, (_, i) =>
        (LISTED[i] ?? [`Page ${i + 1} of 22`]).map((text, down) => ({
          x: 40,
          top: 40 + down * 30,
          text,
        })),
      ),
    );
  const lead = () => review()?.querySelector("[data-scan-lead]")?.textContent;
  const readOn = () => document.querySelector<HTMLElement>("[data-paper-read-on]");

  test("a medication list is read on from its check, and the line holds all of it when the check is left", async () => {
    setFlagOverride("paperwork", false);
    await open();
    await pick(list());
    await expect.poll(lines).toEqual(["medicationList"]);
    await check();
    await expect.poll(lead).toBe("2 medications");
    await userEvent.click(page.elementLocator(await found(readOn)));
    await expect.poll(lead).toBe("4 medications");
    expect(review()?.textContent).toMatch(/Amlodipine|Senna/);
    await userEvent.click(await inReview("Cancel"));
    await waitUntil(() => !review(), "the check closed");
    await check();
    await expect.poll(lead).toBe("4 medications");
    expect(review()?.textContent).toMatch(/Amlodipine|Senna/);
    expect(readOn()).toBeNull();
    // What a note of the same line would store stays the first pages'.
    expect(scansNow()[0]?.found?.text).not.toContain("Amlodipine");
  });
});

describe("a lab report in Jot", () => {
  test("a pasted report is told as one, checked, and saved as an entry on its own day, with its Undo", async () => {
    const { entries } = await open();
    const before = (await entries("labResults")).length;
    await paste(pageText("L02TablePasted"));
    await expect.poll(lines).toEqual(["labResults"]);
    expect(title()).toBe("Lab report");
    expect(await entries("labResults")).toHaveLength(before);
    await check();
    await userEvent.click(await inReview(/^Add \d+ results$/));
    await expect.poll(lines).toEqual(["added"]);
    const saved = (await entries("labResults")).filter(({ occurred_at }) =>
      occurred_at.startsWith("2026-11-18"),
    );
    expect(saved).toHaveLength(1);
    expect(saved[0]?.details).toContain("Hemoglobin");
    await userEvent.click(inLine("Undo"));
    await expect.poll(lines).toEqual(["labResults"]);
    expect(await entries("labResults")).toHaveLength(before);
  });

  const TABLE =
    "Test\tResult\tUnits\tReference Range\nSodium\t139\tmmol/L\t135 - 145\nPotassium\t4.1\tmmol/L\t3.5 - 5.1";
  const ticks = () =>
    [...(review()?.querySelectorAll<HTMLElement>("[data-scan-row]") ?? [])].map((row) => row.dataset.scanRow);

  test.each([
    ["no date", TABLE],
    // A birth date is nobody's day of results.
    ["only a birth date", `Patient: Avery Samplewood\nDOB: 03/14/1948\n${TABLE}`],
  ])(
    "a report with %s is never saved on a day nobody chose: the button goes to the day, and nothing is added until it is picked",
    async (_, text) => {
      const { entries } = await open();
      const before = (await entries("labResults")).length;
      await paste(text);
      await expect.poll(lines).toEqual(["labResults"]);
      await check();
      await expect.poll(ticks).toEqual(["ticked", "ticked"]);
      // No day yet, not even today's, and no Add.
      expect(postedDay("scan-day") ?? "").toBe("");
      expect(
        [...(review()?.querySelectorAll<HTMLButtonElement>("button") ?? [])].filter(
          (one) => /^Add/.test(one.textContent) && !one.disabled,
        ),
      ).toEqual([]);
      const lead = await found(() => review()?.querySelector<HTMLElement>("[data-scan-save]"));
      expect(lead.textContent).toBe("1 to check");
      await userEvent.click(page.elementLocator(lead));
      await expect.poll(() => !!document.activeElement?.closest("[data-scan-day]")).toBe(true);
      expect(await entries("labResults")).toHaveLength(before);
      await typeDay("scan-day", "2026-03-04");
      await expect.poll(() => postedDay("scan-day")).toBe("2026-03-04");
      // The day was each row's only doubt: picked, they can be added.
      await expect.poll(ticks).toEqual(["ticked", "ticked"]);
      await userEvent.click(await inReview(/^Add 2 results$/));
      await expect.poll(lines).toEqual(["added"]);
      const saved = await entries("labResults");
      expect(saved).toHaveLength(before + 1);
      expect(saved.filter(({ occurred_at }) => occurred_at.startsWith("2026-03-04"))).toHaveLength(1);
      expect(saved.some(({ occurred_at }) => occurred_at.startsWith("1948"))).toBe(false);
    },
  );

  // B-3685: the rows came back ticked and the day empty, so Add waited for a day already given.
  test("a day picked for a report with none is still picked after Cancel, and Add takes it", async () => {
    const { entries } = await open();
    await paste(TABLE);
    await expect.poll(lines).toEqual(["labResults"]);
    await check();
    await typeDay("scan-day", "2026-03-04");
    await expect.poll(ticks).toEqual(["ticked", "ticked"]);
    await userEvent.click(await inReview("Cancel"));
    await waitUntil(() => !review(), "back in Jot");
    await check();
    await expect.poll(() => review()?.textContent).toMatch(/Mar\w* 4, 2026/);
    expect(ticks()).toEqual(["ticked", "ticked"]);
    await userEvent.click(await inReview("Add 2 results"));
    await expect.poll(lines).toEqual(["added"]);
    expect(
      (await entries("labResults")).filter(({ occurred_at }) => occurred_at.startsWith("2026-03-04")),
    ).toHaveLength(1);
  });

  test("a page of several dates is an entry a date, and one Undo takes them all", async () => {
    const { entries } = await open();
    const before = (await entries("labResults")).length;
    await paste(pageText("L33DatesPasted"));
    await expect.poll(lines).toEqual(["labResults"]);
    await check();
    await userEvent.click(await inReview(/^Add \d+ results$/));
    await expect.poll(lines).toEqual(["added"]);
    expect((await entries("labResults")).length).toBeGreaterThan(before + 1);
    await userEvent.click(inLine("Undo"));
    await expect.poll(async () => (await entries("labResults")).length).toBe(before);
  });

  test("with the lab scan switched off nothing is read as a report, or offered as one", async () => {
    setFlagOverride("labScan", false);
    await open();
    await paste(pageText("L02TablePasted"));
    await expect.poll(() => lines().length).toBe(1);
    await expect.poll(() => lines()[0]).not.toBe("reading");
    expect(lines()).not.toEqual(["labResults"]);
    await check();
    await userEvent.click(await inStep(/^Read as/));
    expect(await kindsOffered()).not.toContain("Lab report");
  });
});

describe("Read as", () => {
  test("from a check, another way's check takes its place; as a note, Jot is back with the note's line", async () => {
    await open();
    await paste(pageText("L02TablePasted"));
    await expect.poll(lines).toEqual(["labResults"]);
    await check();
    // The menu opens over the check, which is a dialog of its own; Escape closes the menu alone.
    await userEvent.click(await inReview(/^Read it another way/));
    expect(await kindsOffered()).toContain("Contacts");
    await userEvent.keyboard("{Escape}");
    await waitUntil(() => !document.querySelector("[role=menuitemradio]"), "the menu closed");
    expect(review()).not.toBeNull();
    await userEvent.click(await inReview(/^Read it another way/));
    await pickKind("Note");
    await waitUntil(() => !review(), "the check closed");
    await expect.poll(lines).toEqual(["note"]);
    // The results are still a tap away: nothing is pasted again.
    await check();
    await userEvent.click(await inStep(/^Read as/));
    await pickKind("Lab report");
    await expect.poll(lines).toEqual(["labResults"]);
  });

  test("a note already saved can be read as something else; the note stays, and Note isn't offered", async () => {
    const { entries } = await open();
    await paste(WORDS.join("\n"));
    await expect.poll(lines).toEqual(["note"]);
    // Beside another line, so that Jot stays open on the note's own.
    await paste(pageText("L02TablePasted"));
    await expect.poll(lines).toEqual(["labResults", "note"]);
    await check(1);
    await userEvent.click(await inStep("Add note"));
    await expect.poll(lines).toEqual(["labResults", "added"]);
    const notes = await entries("note");
    await userEvent.click(await found(() => document.querySelector<HTMLElement>("[data-quick-read-note]")));
    await expect.poll(() => lines().length).toBe(3);
    await expect.poll(() => lines()[0]).not.toBe("reading");
    await check();
    await userEvent.click(await inStep(/^Read as/));
    const kinds = await kindsOffered();
    expect(kinds).toContain("Lab report");
    expect(kinds).not.toContain("Note");
    expect(await entries("note")).toEqual(notes);
  });
});

describe("the document a line was read from", () => {
  test("switched off, nothing of it is stored or sent, before the save or after", async () => {
    const { entries } = await open();
    // The reader itself is a chunk this page fetches; anything else is counted.
    const sent = vi.spyOn(XMLHttpRequest.prototype, "send");
    const fetched = vi.spyOn(globalThis, "fetch");
    const before = (await entries("labResults")).length;
    await pick(madeUpLabPdf("L01TablePdf"));
    await expect.poll(lines).toEqual(["labResults"]);
    await check();
    await userEvent.click(await found(keepPdf));
    await expect.poll(() => keepPdf()?.checked).toBe(false);
    await userEvent.click(await inReview(/^Add \d+ results$/));
    await expect.poll(lines).toEqual(["added"]);
    expect((await entries("labResults")).length).toBe(before + 1);
    expect(await filesHeld()).toBe(0);
    expect(sent).not.toHaveBeenCalled();
    expect(fetched.mock.calls.filter(([, init]) => init?.body)).toEqual([]);
    expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }, history.state])).not.toMatch(
      /sodium|report\.pdf/i,
    );
    vi.restoreAllMocks();
  });

  test("on at first, it is kept with the entry only once that is saved, and Undo drops it", async () => {
    await open();
    await pick(madeUpLabPdf("L01TablePdf"));
    await expect.poll(lines).toEqual(["labResults"]);
    await check();
    expect((await found(keepPdf)).checked).toBe(true);
    const add = await inReview(/^Add \d+ results$/);
    await expect.element(add).toBeVisible();
    expect(await filesHeld()).toBe(0);
    await userEvent.click(add);
    await expect.poll(lines).toEqual(["added"]);
    expect(await filesHeld()).toBe(1);
    await userEvent.click(inLine("Undo"));
    await expect.poll(lines).toEqual(["labResults"]);
    await expect.poll(filesHeld).toBe(0);
  });

  test("a second PDF read onto the line is kept with the entry too, and Undo drops both", async () => {
    await open();
    await pick(madeUpLabPdf("L01TablePdf"));
    await expect.poll(lines).toEqual(["labResults"]);
    const line = scansNow().find((one) => one.found)!;
    const second = new File([madeUpLabPdf("L01TablePdf")], "page-two.pdf", { type: "application/pdf" });
    growScan(line.id, { ...line.found!, readings: [], file: second });
    await expect.poll(lines).toEqual(["labResults"]);
    await check();
    expect((await found(keepPdf)).checked).toBe(true);
    await userEvent.click(await inReview(/^Add \d+ results$/));
    await expect.poll(lines).toEqual(["added"]);
    await expect
      .poll(async () => (await waiting(TEST_USER.id)).map(({ name }) => name).sort())
      .toEqual(["page-two.pdf", "report.pdf"]);
    await userEvent.click(inLine("Undo"));
    await expect.poll(filesHeld).toBe(0);
  });

  test("read as a note, it is on at first too, and the file goes with the note, its text beside it", async () => {
    setFlagOverride("paperwork", true);
    const { entries } = await open();
    const before = (await entries("note")).length;
    await pick(madeUpLabPdf("L01TablePdf"));
    await expect.poll(lines).toEqual(["labResults"]);
    await check();
    await userEvent.click(await inReview(/^Read it another way/));
    await pickKind("Note");
    await expect.poll(lines).toEqual(["note"]);
    await check();
    await expect.poll(() => !!document.querySelector("[data-quick-note]")).toBe(true);
    expect((await found(keepPdf)).checked).toBe(true);
    await userEvent.click(await inStep("Add note"));
    // The one line there was: Jot closes on it.
    await expect.poll(async () => (await entries("note")).length).toBe(before + 1);
    await expect.poll(async () => (await waiting(TEST_USER.id)).map((one) => !!one.text)).toEqual([true]);
  });

  test("where files are no documents, its PDF is kept only once switched on", async () => {
    setFlagOverride("paperwork", false);
    await open();
    await pick(madeUpLabPdf("L01TablePdf"));
    await expect.poll(lines).toEqual(["labResults"]);
    await check();
    expect((await found(keepPdf)).checked).toBe(false);
  });

  test("isn't offered for medicines, contacts or pasted words, which have no file or nowhere to keep one", async () => {
    // As it is where files are no documents: with those on, a list's file is Paperwork.
    setFlagOverride("paperwork", false);
    await open();
    await paste(pageText("L02TablePasted"));
    await expect.poll(lines).toEqual(["labResults"]);
    expect(keepPdf()).toBeNull();
    await pick(
      madeUpPdf([
        [
          { x: 0, top: 0, text: "Lisinopril 10 mg tablet" },
          { x: 0, top: 24, text: "Take 1 tablet by mouth daily" },
          { x: 0, top: 48, text: "Aspirin 81 mg tablet" },
          { x: 0, top: 72, text: "Take 1 tablet by mouth daily" },
        ],
      ]),
    );
    await expect.poll(lines).toEqual(["medicationList", "labResults"]);
    expect(keepPdf()).toBeNull();
  });
});

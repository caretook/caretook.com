import type { LabResult } from "@caretook/data/schema";
import type { PagesToSort } from "~/lib/paperwork/pagesSorted";
import type * as LabHistory from "~/lib/timeline/labHistory.sync";
import type { Device } from "../../../../../test/device";

import { common, scan } from "@caretook/data/i18n";
import { LAB_PAGES } from "@caretook/data/scan-lab-pages";
import { photographed } from "@caretook/data/scan-pages";
import { afterEach, beforeAll, beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { closeQuickEntry, offerQuickEntry, quickEntryIsOpen } from "~/lib/assistant/quickEntryOpen";
import { forgetDeviceFiles, waiting } from "~/lib/documents/deviceFiles";
import { dropWaitingScans, scansNow } from "~/lib/scan/waitingScans";
import { clearToasts } from "~/components/ui";
import { clearRecentActions } from "~/lib/app-shell/recentActions";
import { encoded } from "../../../../../test/encoded";
import { postedDay, typeDay } from "../../../../../test/dayField";
import { renderWithDevice } from "../../../../../test/device";
import { pasteText } from "../../../../../test/pasteText";
import { fx, pgJson, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import { madeUpLabPdf, madeUpLongLabPdf } from "../../../../../test/madeUpLabPdf";
import { madeUpPdf, wholePage } from "../../../../../test/madeUpPdf";
import { capture, onPhone } from "../../../../../test/standInCapture";
import * as entryRoute from "./route";

// The phone's own reader, for the photo's case only: the website's cases never reach it.
vi.mock("@capacitor/core", () => import("../../../../../test/standInCapture"));
vi.mock("@capacitor/app", () => ({
  App: { addListener: () => Promise.resolve({ remove: () => Promise.resolve() }) },
}));
vi.mock("capacitor-secure-storage-plugin", () => import("../../../../../test/emptyKeychain"));
// The phone's SQLite: the browser's, which has the same class.
vi.mock("@powersync/capacitor", async () => ({
  PowerSyncDatabase: (await import("@powersync/web")).PowerSyncDatabase,
}));

// The read of the group's lab history, held back or made to fail by a test (made up: the device's own never is).
const history = vi.hoisted(() => ({ hold: null as Promise<void> | null, fail: false }));
vi.mock("~/lib/timeline/labHistory.sync", async (original) => {
  const real = await original<typeof LabHistory>();
  return {
    ...real,
    loadLabHistoryRows: async (...args: Parameters<typeof real.loadLabHistoryRows>) => {
      await history.hold;
      if (history.fail) throw new Error("made up");
      return real.loadLabHistoryRows(...args);
    },
  };
});

// A long file is sorted here, not in its worker (that is sortPaper's own test): unbuilt, a worker loads every module anew.
vi.mock("~/lib/paperwork/askWorker", () => ({
  askWorker: async (worker: Worker, question: PagesToSort) => {
    worker.terminate();
    return (await import("~/lib/paperwork/pagesSorted")).pagesSorted(question);
  },
}));

// A lab report scanned into a Lab results entry on the website: the PDF or the pasted text, the review, the
// save and its one Undo. What each page reads as is the rules' own tests' (packages/data/src/domain/scan).
// Every report is made up.

const ROUTE = { path: "/app/groups/:groupId/entries/:entryId", module: entryRoute };
const path = (id: string) => `/app/groups/${TEST_GROUP.id}/entries/${id}`;
const NEW = `${path("new")}?kind=labResults`;

/** Six values, collected 2026-12-03: Sodium first, flagged low. */
const TABLE = "L01TablePdf";
const PASTED = LAB_PAGES.find((one) => one.id === "L02TablePasted")!
  .lines.map((line) => line.text)
  .join("\n");
const SODIUM: LabResult = { name: "Sodium", value: 140, unit: "mmol/L" };

const SECTION = () => document.querySelector<HTMLElement>('main header [data-region="lab-results"]');
const shown = () => [...(SECTION()?.querySelectorAll("li") ?? [])].map((li) => li.textContent);
const scanButton = () => page.getByRole("button", { name: "Paste or use a PDF", exact: true });
const rows = () => [...document.querySelectorAll<HTMLElement>("[data-scan-review] [data-scan-row]")];
const ticks = () => rows().map((row) => row.getAttribute("data-scan-row"));
/** A row's printed line: shown once its other values are opened, or by itself on a row in doubt. */
const opened = async (row: number) => {
  await userEvent.click(
    page.elementLocator(await found(() => rows()[row]?.querySelector<HTMLElement>("[data-scan-rest]"))),
  );
  return found(() => rows()[row]?.querySelector<HTMLElement>("[data-scan-source]"));
};
const primary = () => document.querySelector("[data-scan-save]")?.textContent;
/** A save's toast comes after its rows: a test that ends before it leaves it, and its Undo, to the next one. */
const toldOfSave = () => found(() => document.querySelector("[data-labs-scanned]"));
const save = (count: number) =>
  page.getByRole("button", { name: `Add ${count} result${count === 1 ? "" : "s"}`, exact: true });

/** "Keep this document", in the check. */
const keepSwitch = () => document.querySelector<HTMLInputElement>("[data-keep-document]");

/** Leaves the review by its Cancel: nothing is saved, and the entry can be scanned into again. */
const cancelReview = async () => {
  await userEvent.click(page.getByRole("button", { name: common.text.kit.cancel, exact: true }));
  await waitUntil(() => !document.querySelector("[data-scan-review]"), "the review to close");
};

const pickPdf = async (pdf: Blob) => {
  const input = await found(() => document.querySelector<HTMLInputElement>("[data-scan-file]"));
  const files = new DataTransfer();
  files.items.add(new File([pdf], "report.pdf", { type: "application/pdf" }));
  input.files = files.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
};
const paste = (text: string) => pasteText(text);
/** A made-up PDF page: each line's cells at their columns' places. */
const sheet = (...lines: string[][]) =>
  lines.flatMap((cells, row) => cells.map((text, k) => ({ x: [0, 200, 300, 400][k]!, top: 24 * row, text })));
const HEAD = ["Test", "Result", "Units", "Reference Range"];
/** The group's Lab results entries as stored: their values, day and whether all day. */
const reports = async (device: Device) =>
  (
    await device.query<{
      details: string | null;
      occurred_at: string;
      time_zone: string;
      all_day: number | null;
    }>(
      "SELECT details, occurred_at, time_zone, all_day FROM timeline_entry WHERE kind = 'labResults' AND deleted_at IS NULL",
      [],
    )
  ).map((row) => ({
    results: row.details ? (JSON.parse(row.details) as { results: LabResult[] }).results : null,
    at: row.occurred_at,
    // An all-day entry's day is read in its own zone, the one it was saved in, as every screen does.
    day: new Date(row.occurred_at).toLocaleDateString("en-CA", { timeZone: row.time_zone }),
    allDay: !!row.all_day,
  }));

// The PDF reader and its worker, loaded ahead by reading a PDF: on a busy machine that alone can outlast the
// first test's wait for its rows.
beforeAll(async () => {
  await (await import("~/lib/scan/webPdf")).readWebPdf(madeUpLabPdf(TABLE));
});
beforeEach(() => {
  capture.reset();
  history.hold = null;
  history.fail = false;
});
afterEach(() => {
  clearRecentActions();
  clearToasts();
});

describe("Scan report, on the website", () => {
  test("a new entry: the PDF's rows are checked, one fixed in its opened row, saved with the report's day, and one Undo takes them back", async () => {
    const device = await renderWithDevice({ route: ROUTE, url: NEW, role: "caretaker", fixtures: [] });
    await userEvent.click(scanButton());
    await pickPdf(madeUpLabPdf(TABLE));
    await expect.poll(ticks).toEqual(Array.from({ length: 6 }, () => "ticked"));
    // A sure row is one line; its printed line comes with its other values, on a tap.
    expect(rows()[0]?.querySelector("[data-scan-source]")).toBeNull();
    expect((await opened(0)).textContent).toContain("Sodium 131 L mmol/L 135 - 145");
    // Nothing is stored before Save, not even the draft.
    expect(await reports(device)).toEqual([]);

    // The row is open, every value a box: the result is set right there, and Done closes it.
    const result = await found(() => rows()[0]?.querySelector<HTMLInputElement>("[data-scan-box='result']"));
    await userEvent.fill(page.elementLocator(result), "132");
    await userEvent.click(
      page.elementLocator(rows()[0] as HTMLElement).getByRole("button", { name: "Done" }),
    );
    await userEvent.click(save(6));

    await expect.poll(async () => (await reports(device))[0]?.results?.length).toBe(6);
    const [report] = await reports(device);
    expect(report?.results?.[0]).toEqual({
      name: "Sodium",
      value: 132,
      unit: "mmol/L",
      low: 135,
      high: 145,
      flag: "low",
    });
    expect(report?.allDay).toBe(true);
    expect(report?.day).toBe("2026-12-03");
    await expect.poll(() => shown().length).toBe(6);

    const undo = page.getByRole("button", { name: common.text.kit.undo, exact: true });
    await expect.poll(() => undo.all()).toHaveLength(1);
    await userEvent.click(undo);
    // The entry stays, with the values it had before: none. And when it was before: not the report's day.
    await expect.poll(async () => (await reports(device)).map((one) => one.results)).toEqual([null]);
    await expect.poll(async () => (await reports(device))[0]?.allDay).toBe(false);
    const [back] = await reports(device);
    expect(back?.day).not.toBe("2026-12-03");
  });

  test("a page with three dates: a new entry takes the newest, each other date is an entry of its own, a second scan finds them all here, and one Undo removes what the save made", async () => {
    const device = await renderWithDevice({ route: ROUTE, url: NEW, role: "caretaker", fixtures: [] });
    const days = async () =>
      (await reports(device)).map((one) => [one.day, one.results?.length ?? 0, one.allDay]).sort();
    await userEvent.click(scanButton());
    // Four tests over three dates, two cells empty: ten values.
    await pickPdf(madeUpLabPdf("L32DatesPdf"));
    await expect.poll(ticks).toEqual(Array.from({ length: 10 }, () => "ticked"));
    // Before Save the review says that each date becomes an entry, and shows the rows under their dates,
    // the newest first.
    expect(document.querySelector("[data-scan-lead]")?.textContent).toContain("10 results on 3 dates");
    expect(
      [...document.querySelectorAll("[data-scan-group]")].map((group) => [
        group.getAttribute("data-scan-group"),
        group.querySelectorAll("[data-scan-row]").length,
      ]),
    ).toEqual([
      ["2026-12-01", 4],
      ["2026-09-02", 3],
      ["2026-06-03", 3],
    ]);
    await userEvent.click(save(10));

    await expect.poll(days).toEqual([
      ["2026-06-03", 3, true],
      ["2026-09-02", 3, true],
      ["2026-12-01", 4, true],
    ]);
    // The entry in hand is the newest date's; one line says what was saved, with one Undo.
    await expect.poll(() => shown().length).toBe(4);
    const saved = await found(() => document.querySelector<HTMLElement>("[data-labs-scanned]"));
    expect([saved.dataset.labsScanned, saved.dataset.labReports]).toEqual(["10", "3"]);
    expect(saved.textContent).toContain("10 results added, in 3 reports");

    // Scanned again, every value is here already: the entry's own tests, and the others by test and day.
    await userEvent.click(scanButton());
    await pickPdf(madeUpLabPdf("L32DatesPdf"));
    await expect.poll(() => rows().length).toBe(10);
    expect(ticks().filter((tick) => tick === "ticked")).toEqual([]);
    // With nothing to add there is one button, and it says so.
    expect(document.querySelectorAll("[data-scan-here] [data-scan-row]")).toHaveLength(10);
    await userEvent.click(page.getByRole("button", { name: "Done", exact: true }));

    const undo = page.getByRole("button", { name: common.text.kit.undo, exact: true });
    await expect.poll(() => undo.all()).toHaveLength(1);
    await userEvent.click(undo);
    // The entry in hand stays, empty; the two the save made are gone.
    await expect.poll(async () => (await reports(device)).map((one) => one.results)).toEqual([null]);
  });

  const BOTH =
    "Collected: 03/04/2026\nUrinalysis\nTest\tResult\tUnits\tReference Range\nSpecific Gravity\t1.015\t\t1.005 - 1.030\nGlucose\t12\tmg/dL\t0 - 15\nProtein\t8\tmg/dL\t0 - 14\n" +
    "Metabolic Panel\nTest\tResult\tUnits\tReference Range\nGlucose\t88\tmg/dL\t0 - 99\nSodium\t139\tmmol/L\t135 - 145\nALT\t22\tU/L\t7 - 40";
  const overs = () => [...document.querySelectorAll<HTMLElement>("[data-scan-over]")];
  /** The one question that asks. */
  const card = () => found(() => document.querySelector<HTMLElement>("[data-scan-now]"));
  /** A tap on an answer: of the card, once it asks about `of`, or of a group's own question. */
  const say = async (answer: string, of: string | RegExp = "", at?: () => HTMLElement | undefined) => {
    await expect.poll(async () => (await (at ? found(at) : card())).textContent).toMatch(of);
    await userEvent.click(
      page.elementLocator(await (at ? found(at) : card())).getByRole("button", { name: answer, exact: true }),
    );
  };
  const savedNames = async (device: Device) =>
    (await reports(device))[0]?.results?.map(({ name, value }) => `${name} ${value}`);

  test("a page with urine and blood asks once a group, over its rows, and each row is saved by the answer", async () => {
    const device = await renderWithDevice({ route: ROUTE, url: NEW, role: "caretaker", fixtures: [] });
    await userEvent.click(scanButton());
    await paste(BOTH);
    await expect.poll(() => overs().length).toBe(1);
    // The rest is read clearly; each group counts once.
    expect(primary()).toMatch(/2/);
    expect((await card()).querySelector("[data-scan-answer]")?.textContent).toBe("Urine");
    await say("Urine", "Protein");
    await expect.poll(async () => (await card()).textContent).toContain("Sodium");
    expect((await card()).querySelector("[data-scan-answer]")?.textContent).toBe("Blood");
    expect(overs()[1]?.textContent).toContain("Glucose, Urine");
    await say("Urine", "Sodium");
    const blood = () => overs().find((one) => one.textContent.includes("Sodium"));
    await expect.poll(() => blood()?.textContent).toContain("Sodium, Urine");
    // "Change" asks again, and the other answer puts the printed names back.
    await userEvent.click(
      page.elementLocator(
        await found(() => blood()?.querySelector<HTMLElement>("[data-scan-answered] button")),
      ),
    );
    await say("Blood", "Sodium", blood);
    await expect.poll(() => blood()?.textContent).not.toContain("Sodium, Urine");
    await userEvent.click(save(6));
    await expect
      .poll(() => savedNames(device))
      .toEqual([
        ...["Specific Gravity 1.015", "Glucose, Urine 12", "Protein, Urine 8"],
        ...["Glucose 88", "Sodium 139", "ALT 22"],
      ]);
  });

  test("Other asks a group row by row, where a name can be typed; an unanswered row isn't saved", async () => {
    const device = await renderWithDevice({ route: ROUTE, url: NEW, role: "caretaker", fixtures: [] });
    await userEvent.click(scanButton());
    await paste(BOTH);
    await say("Other", "Protein");
    await say("Urine", /^(?!.*Protein).*Glucose/s);
    await say("Other", /^(?!.*Glucose).*Protein/s);
    const box = await found(() =>
      document.querySelector<HTMLInputElement>("[data-scan-now] [data-scan-other-box]"),
    );
    await userEvent.fill(box, "Zorb Protein");
    await say("Use this");
    // A name typed is an answer of its own: the row is no more of the group.
    await expect.poll(async () => (await card()).textContent).toContain("Sodium");
    expect(document.querySelector("[data-scan-part=checked]")?.textContent).toContain("Zorb Protein");
    await userEvent.click(save(4));
    await expect
      .poll(() => savedNames(device))
      .toEqual(["Specific Gravity 1.015", "Glucose, Urine 12", "Zorb Protein 8", "ALT 22"]);
  });

  test("a page that names two days of taking: each day is asked once for its rows, none saved before, and each is saved on its own", async () => {
    const device = await renderWithDevice({ route: ROUTE, url: NEW, role: "caretaker", fixtures: [] });
    await userEvent.click(scanButton());
    await paste(
      "Collected: 03/04/2026\nTest\tResult\tUnits\tReference Range\nSodium\t139\tmmol/L\t135 - 145\nPotassium\t4.1\tmmol/L\t3.5 - 5.1\n" +
        "Collected: 02/01/2026\nTest\tResult\tUnits\tReference Range\nHemoglobin\t13.5\tg/dL\t12.0 - 16.0\nPlatelets\t250\tx10E3/uL\t150 - 400",
    );
    await expect.poll(ticks).toEqual(["ticked", "ticked", "ticked", "ticked"]);
    expect(primary()).toBe("2 to check");
    expect(document.querySelector("[data-scan-pick-day]")).toBeNull();
    expect(document.querySelector("[data-scan-lead]")?.textContent).toContain("2 dates");
    const asks = () =>
      [...document.querySelectorAll<HTMLElement>("[data-scan-ask]")].map((one) => one.dataset.scanAsk);
    expect(asks()).toEqual(["day-2026-03-04"]);
    expect(document.querySelector('[data-scan-badge="check"]')).toBeNull();
    for (const day of ["2026-03-04", "2026-02-01"])
      await userEvent.click(
        page.elementLocator(
          await found(() => document.querySelector<HTMLElement>(`[data-scan-answer="${day}"]`)),
        ),
      );
    await expect.poll(ticks).toEqual(["ticked", "ticked", "ticked", "ticked"]);
    await userEvent.click(save(4));
    await expect.poll(async () => (await reports(device)).length).toBe(2);
    const days = (await reports(device)).map((one) => [one.day, one.results?.map((result) => result.name)]);
    expect(days.sort()).toEqual([
      ["2026-02-01", ["Hemoglobin", "Platelets"]],
      ["2026-03-04", ["Sodium", "Potassium"]],
    ]);
  });

  test("a page that proves no day: the clean rows show their tick, the button goes to the day, asked once for the page; on a day the group has one of its values that row is here, and only the other ticks; and once a day is picked the entry is on it", async () => {
    // Another entry of the group holds Sodium on the first day picked.
    const other = fx.labResults({
      occurredAt: "2026-03-05T20:00:00.000Z",
      details: pgJson({ results: [{ name: "Sodium", value: 139, unit: "mmol/L" }] }),
    });
    const device = await renderWithDevice({ route: ROUTE, url: NEW, role: "caretaker", fixtures: [other] });
    await userEvent.click(scanButton());
    await paste(
      "Reported: 03/09/2026\nTest\tResult\tUnits\tReference Range\nSodium\t139\tmmol/L\t135 - 145\nPotassium\t4.1\tmmol/L\t3.5 - 5.1",
    );
    await expect.poll(ticks).toEqual(["ticked", "ticked"]);
    expect(primary()).toBe("1 to check");
    await found(() => document.querySelector("[data-scan-pick-day]"));
    expect(postedDay("scan-day")).toBe("");
    await typeDay("scan-day", "2026-03-05");
    await expect.poll(() => ticks().filter((tick) => tick === "ticked")).toHaveLength(1);
    expect(document.querySelector('[data-scan-row="ticked"]')?.textContent).toContain("Potassium");
    expect(document.querySelector('[data-scan-badge="here"]')).not.toBeNull();
    await expect.element(save(1)).toBeEnabled();
    await typeDay("scan-day", "2026-03-04");
    await expect.poll(ticks).toEqual(["ticked", "ticked"]);
    await userEvent.click(save(2));
    const made = async () => (await reports(device)).find((one) => one.results?.length === 2);
    await expect.poll(made).toBeDefined();
    const report = await made();
    expect(report?.day).toBe("2026-03-04");
    expect(report?.allDay).toBe(true);
  });

  test("a dated page, then a page with no date that nothing ties to it: both wait for that day, and the dated row alone does not", async () => {
    const device = await renderWithDevice({ route: ROUTE, url: NEW, role: "caretaker", fixtures: [] });
    await userEvent.click(scanButton());
    await pickPdf(
      madeUpPdf([
        sheet(["Collected: 03/04/2026"], HEAD, ["Sodium", "139", "mmol/L", "135 - 145"]),
        sheet(HEAD, ["Potassium", "4.1", "mmol/L", "3.5 - 5.1"]),
      ]),
    );
    await expect.poll(ticks).toEqual(["ticked", "ticked"]);
    expect(primary()).toBe("1 to check");
    // Without the other page's row, the dated one doesn't wait for its day.
    const undated = page.elementLocator(await found(() => rows()[1])).getByRole("checkbox");
    await userEvent.click(undated);
    await expect.element(save(1)).toBeEnabled();
    await userEvent.click(undated);
    await expect.poll(primary).toBe("1 to check");
    const lead = () => document.querySelector("[data-scan-lead]")?.textContent;
    const asRead = lead();
    // On the other page's day, both are of one day, and the line says no more that one has none.
    await typeDay("scan-day", "2026-03-04");
    await expect.poll(lead).not.toBe(asRead);
    expect(lead()).toMatch(/Mar\w* 4, 2026.*2 results/);
    expect(lead()).not.toContain("no date");
    await typeDay("scan-day", "2026-03-11");
    await expect.poll(ticks).toEqual(["ticked", "ticked"]);
    await userEvent.click(save(2));
    // Two days: an entry each, each with its own value.
    await expect
      .poll(async () =>
        (await reports(device)).map((report) => report.results?.map(({ name }) => name)).sort(),
      )
      .toEqual([["Potassium"], ["Sodium"]]);
  });

  test("a stored entry and a page with no date beside a dated one: the undated row opens unticked with no day to pick and ticked goes on the entry, the dated one a report of its own", async () => {
    const entry = fx.labResults({ title: "Panel", details: pgJson({ results: [SODIUM] }) });
    const device = await renderWithDevice({ route: ROUTE, url: path(entry.id), fixtures: [entry] });
    await userEvent.click(scanButton());
    await pickPdf(
      madeUpPdf([
        sheet(["Collected: 03/04/2026"], HEAD, ["Chloride", "101", "mmol/L", "98 - 107"]),
        sheet(HEAD, ["Potassium", "4.1", "mmol/L", "3.5 - 5.1"]),
      ]),
    );
    // The undated page's row opens unticked, its day in doubt; nothing asks for a day.
    await expect.poll(ticks).toEqual(["ticked", "unticked"]);
    expect(document.querySelector("[data-scan-day]")).toBeNull();
    // The person's tick says it is this entry's; the dated page is a report of its own day, and no date moves.
    const [before] = await reports(device);
    await userEvent.click(page.getByRole("button", { name: scan.text.review.addYes }));
    await userEvent.click(save(2));
    await expect
      .poll(async () =>
        (await reports(device)).map((report) => report.results?.map(({ name }) => name)).sort(),
      )
      .toEqual([["Chloride"], ["Sodium", "Potassium"]]);
    const mine = (await reports(device)).find((report) => report.results?.length === 2);
    expect(mine?.at).toBe(before?.at);
  });

  test("a stored entry, the undated row closed with Done instead of a tick: the dated row is still a report of its own", async () => {
    const entry = fx.labResults({ title: "Panel", details: pgJson({ results: [SODIUM] }) });
    const device = await renderWithDevice({ route: ROUTE, url: path(entry.id), fixtures: [entry] });
    await userEvent.click(scanButton());
    await pickPdf(
      madeUpPdf([
        sheet(["Collected: 03/04/2026"], HEAD, ["Chloride", "101", "mmol/L", "98 - 107"]),
        sheet(HEAD, ["Potassium", "4.1", "mmol/L", "3.5 - 5.1"]),
      ]),
    );
    await expect.poll(ticks).toEqual(["ticked", "unticked"]);
    await opened(1);
    await userEvent.click(page.elementLocator(await found(() => document.querySelector("[data-scan-done]"))));
    await expect.poll(ticks).toEqual(["ticked", "ticked"]);
    await userEvent.click(save(2));
    await expect
      .poll(async () =>
        (await reports(device)).map((report) => report.results?.map(({ name }) => name)).sort(),
      )
      .toEqual([["Chloride"], ["Sodium", "Potassium"]]);
  });

  test("an entry with values: a page with no date says the entry's day it is saved under; the scan adds after them, a test it holds comes unticked, and its date stays", async () => {
    const entry = fx.labResults({
      title: "Panel",
      occurredAt: "2024-02-09T18:00:00.000Z",
      details: pgJson({ results: [SODIUM] }),
    });
    const device = await renderWithDevice({ route: ROUTE, url: path(entry.id), fixtures: [entry] });
    const [before] = await reports(device);
    await userEvent.click(scanButton());
    await paste("Test\tResult\tUnits\tReference Range\nPotassium\t4.1\tmmol/L\t3.5 - 5.1");
    await expect.poll(() => rows().length).toBe(1);
    expect(document.querySelector("[data-scan-lead]")?.textContent).toMatch(/Feb\w* 9, 2024/);
    await cancelReview();

    await userEvent.click(scanButton());
    await pickPdf(madeUpLabPdf(TABLE));
    // What the entry holds is folded under the rows to add.
    await expect.poll(ticks).toEqual(["ticked", "ticked", "ticked", "ticked", "ticked", "unticked"]);
    expect(
      document.querySelector('[data-scan-here] [data-scan-row] [data-scan-badge="here"]'),
    ).not.toBeNull();
    await userEvent.click(save(5));
    await expect.poll(async () => (await reports(device))[0]?.results?.length).toBe(6);
    const [after] = await reports(device);
    expect(after?.results?.slice(0, 2)).toMatchObject([SODIUM, { name: "Potassium", value: 4.1 }]);
    expect(after?.at).toBe(before?.at);
    await toldOfSave();
  });

  test("values that sync in while the review is open, or are changed after the save, outlive the save and its Undo", async () => {
    const entry = fx.labResults({ title: "Panel", details: pgJson({ results: [SODIUM] }) });
    const device = await renderWithDevice({ route: ROUTE, url: path(entry.id), fixtures: [entry] });
    /** Another member's write to the entry arrives. */
    const syncIn = async (results: LabResult[]) => {
      await device.sync([{ ...entry, row: { ...entry.row, details: pgJson({ results }) } }]);
      await device.settle();
    };
    const stored = async () => (await reports(device))[0]?.results ?? [];
    await userEvent.click(scanButton());
    await paste(
      "Collected: 12/03/2026\nTest\tResult\tUnits\tReference Range\nPotassium\t4.1\tmmol/L\t3.5 - 5.1\nChloride\t101\tmmol/L\t98 - 107",
    );
    await expect.poll(ticks).toEqual(["ticked", "ticked"]);
    const theirs: LabResult = { name: "Glucose", value: 92, unit: "mg/dL" };
    const chloride: LabResult = { name: "Chloride", value: 99, unit: "mmol/L" };
    // One of the scan's own tests came in too: the save stops on its row, and theirs stands.
    await syncIn([{ ...SODIUM, value: 138 }, theirs, chloride]);
    await userEvent.click(save(2));
    await expect.poll(() => rows()[1]?.textContent).toContain("already here");
    expect(await stored()).toHaveLength(3);
    await userEvent.click(page.elementLocator(rows()[1] as HTMLElement).getByRole("checkbox"));
    await userEvent.click(save(1));
    await expect
      .poll(async () => (await stored()).map(({ name, value }) => [name, value]))
      .toEqual([
        ["Sodium", 138],
        ["Glucose", 92],
        ["Chloride", 99],
        ["Potassium", 4.1],
      ]);

    // After the save someone sets Glucose right: the Undo takes out the scan's value alone.
    await syncIn([{ ...SODIUM, value: 138 }, { ...theirs, value: 95 }, chloride, (await stored())[3]!]);
    await userEvent.click(page.getByRole("button", { name: common.text.kit.undo, exact: true }));
    await expect
      .poll(async () => (await stored()).map(({ name, value }) => [name, value]))
      .toEqual([
        ["Sodium", 138],
        ["Glucose", 95],
        ["Chloride", 99],
      ]);
  });

  test("an entry that holds a test: on a page with several dates only its own date's value is here already", async () => {
    const entry = fx.labResults({
      occurredAt: "2026-12-01T20:00:00.000Z",
      details: pgJson({ results: [{ name: "Glucose", value: 92, unit: "mg/dL" }] }),
    });
    await renderWithDevice({ route: ROUTE, url: path(entry.id), fixtures: [entry] });
    await userEvent.click(scanButton());
    await pickPdf(madeUpLabPdf("L32DatesPdf"));
    await expect.poll(() => rows().length).toBe(10);
    const here = [...document.querySelectorAll("[data-scan-here] [data-scan-row]")];
    expect(here.map((row) => row.textContent)).toEqual([expect.stringContaining("Glucose")]);
    expect(ticks().filter((tick) => tick === "ticked")).toHaveLength(9);
  });

  test("two dates that read two ways and mirror each other, on an entry that holds the test: answered, each is an entry of its own, so neither value is here already", async () => {
    const entry = fx.labResults({
      occurredAt: "2026-12-01T20:00:00.000Z",
      details: pgJson({ results: [{ name: "Glucosa", value: 92, unit: "mg/dL" }] }),
    });
    const device = await renderWithDevice({ route: ROUTE, url: path(entry.id), fixtures: [entry] });
    await userEvent.click(scanButton());
    const head = ["Prueba", "Resultado", "Unidades", "Valores de referencia"];
    await pickPdf(
      madeUpPdf([
        sheet(["Fecha de toma: 03/04/2026"], head, ["Glucosa", "101", "mg/dL", "70 - 99"]),
        sheet(["Fecha de toma: 04/03/2026"], head, ["Glucosa", "105", "mg/dL", "70 - 99"]),
      ]),
    );
    // Each question offers both days: the first is answered 3 April, the second 4 March.
    const picks = (day: string) => [
      ...document.querySelectorAll<HTMLElement>(`[data-scan-pick-group="${day}"]`),
    ];
    await expect.poll(() => picks("2026-04-03").length).toBe(1);
    await userEvent.click(page.elementLocator(await found(() => picks("2026-04-03")[0])));
    await expect.poll(() => document.querySelectorAll("[data-scan-answered-thing]").length).toBe(1);
    await userEvent.click(page.elementLocator(await found(() => picks("2026-03-04")[0])));
    await expect.poll(ticks).toEqual(["ticked", "ticked"]);
    await userEvent.click(save(2));
    await expect.poll(async () => (await reports(device)).length).toBe(3);

    // Someone sets one of the new entries' values right: the Undo leaves that entry, and takes the other.
    const [made] = await device.query<{ id: string }>(
      "SELECT id FROM timeline_entry WHERE kind = 'labResults' AND details LIKE '%105%'",
    );
    const mine: LabResult[] = [{ name: "Glucosa", value: 150, unit: "mg/dL" }];
    await device.sync([
      { ...entry, id: made!.id, row: { ...entry.row, id: made!.id, details: pgJson({ results: mine }) } },
    ]);
    await device.settle();
    await userEvent.click(page.getByRole("button", { name: common.text.kit.undo, exact: true }));
    await expect
      .poll(async () => (await reports(device)).map((one) => one.results?.[0]?.value).sort())
      .toEqual([150, 92]);
  });

  test("a date that may start with its year offers its two days, and a pick ticks its rows; date columns that each read two ways ask a question each, and a past result is offered none of the report's days", async () => {
    await renderWithDevice({ route: ROUTE, url: NEW, role: "caretaker", fixtures: [] });
    await userEvent.click(scanButton());
    await paste("Collected: 26-01-09\nTest\tResult\tUnits\tReference Range\nSodium\t139\tmmol/L\t135 - 145");
    const pick = (day: string) => document.querySelector<HTMLElement>(`[data-scan-pick-group="${day}"]`);
    await expect.poll(() => !!pick("2009-01-26") && !!pick("2026-01-09")).toBe(true);
    expect(document.querySelector("[data-scan-now]")?.textContent).toContain("Sodium");
    await userEvent.click(page.elementLocator(await found(() => pick("2026-01-09"))));
    await expect.poll(ticks).toEqual(["ticked"]);
    // With an answer given, leaving is asked about.
    await userEvent.click(page.getByRole("button", { name: common.text.kit.cancel, exact: true }));
    await userEvent.click(page.getByRole("button", { name: scan.text.review.leave, exact: true }));
    await waitUntil(() => !document.querySelector("[data-scan-review]"), "the review to close");

    await userEvent.click(scanButton());
    await paste(
      "Prueba\t05/01/2026\t01/05/2026\t03/02/2026\tUnidades\tValores de referencia\nSodio\t139\t140\t141\tmmol/L\t135 - 145\n" +
        "Resultados anteriores\nPotasio\n02/31/2026 4.1 mmol/L",
    );
    await expect.poll(primary).toBe("3 to check");
    // The past result's own date can't be read: no day for the page is asked, which would be put on it.
    expect(document.querySelector("[data-scan-day]")).toBeNull();
    expect(document.querySelector("[data-scan-pick-day]")).toBeNull();
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector('[data-scan-pick-group="2026-01-05"]'))),
    );
    // One order for the page's dates: three days, a column each, and the past result still unticked.
    await expect.poll(() => ticks().filter((one) => one === "ticked").length).toBe(3);
    expect(ticks()).toHaveLength(4);
  });

  test("a number the form would refuse is asked, with both it may be, and typed as it was it is asked again; left so, it is counted at the foot, never saved, and what is said after saving says it wasn't added, once", async () => {
    const device = await renderWithDevice({ route: ROUTE, url: NEW, role: "caretaker", fixtures: [] });
    await userEvent.click(scanButton());
    await paste("Collected: 12/03/2026\nTest\tResult\tUnits\nPlatelets\t1.200\t10^3/uL\nSodium\t139\tmmol/L");
    await expect.poll(ticks).toEqual(["ticked"]);
    const needLook = () =>
      document.querySelector("[data-scan-need-look]")?.getAttribute("data-scan-need-look");
    expect(needLook()).toBe("1");
    // It may be two numbers: both are offered, and what was read is no answer.
    const answers = () =>
      [...document.querySelectorAll("[data-scan-ask$='-result'] [data-scan-answer]")].map(
        (one) => one.textContent,
      );
    expect(answers()).toEqual(["1.2", "1,200"]);
    await userEvent.click(page.getByRole("button", { name: "Other", exact: true }));
    await userEvent.fill(
      page.elementLocator(await found(() => document.querySelector("[data-scan-other-box]"))),
      "1.200",
    );
    await userEvent.keyboard("{Enter}");
    await expect.poll(answers).toEqual(["1.2", "1,200"]);
    expect(needLook()).toBe("1");
    await userEvent.click(save(1));
    await expect
      .poll(async () => (await reports(device))[0]?.results?.map(({ name }) => name))
      .toEqual(["Sodium"]);
    const said = await found(() => document.querySelector("[data-labs-scanned]"));
    expect(said.textContent).toContain("1 not added");
    // The draft's own "saved" isn't said beside it.
    expect(document.querySelectorAll('[role="alertdialog"]')).toHaveLength(1);
  });

  test("a Spanish page's 250.000 is 250 or 250,000: the person picks, the range follows, and that is what is saved", async () => {
    const device = await renderWithDevice({ route: ROUTE, url: NEW, role: "caretaker", fixtures: [] });
    await userEvent.click(scanButton());
    await paste(
      "Fecha de toma: 3 de diciembre de 2026\nPrueba\tResultado\tUnidades\tValores de referencia\nPlaquetas\t250.000\t/uL\t150.000 - 400.000",
    );
    const asked = await found(() => document.querySelector<HTMLElement>("[data-scan-ask]"));
    expect(ticks()).toEqual([]);
    await userEvent.click(page.elementLocator(asked).getByRole("button", { name: "250,000", exact: true }));
    // One pick settles the result and its range: nothing is left to ask, and the row is ticked.
    await expect.poll(ticks).toEqual(["ticked"]);
    expect(document.querySelector("[data-scan-ask]")).toBeNull();
    await userEvent.click(save(1));
    await expect
      .poll(async () => (await reports(device))[0]?.results?.[0])
      .toEqual({ name: "Plaquetas", value: 250000, unit: "/uL", low: 150000, high: 400000 });
  });

  test("pasted text's review waits for the group's history: a value the group has opens unticked however slow the read, Cancel saves nothing (no entry is made for the draft), and a read that fails is said", async () => {
    // Another entry of the group holds Hemoglobin on the pasted report's day.
    const other = fx.labResults({
      occurredAt: "2026-11-18T20:00:00.000Z",
      details: pgJson({ results: [{ name: "Hemoglobin", value: 11.2, unit: "g/dL" }] }),
    });
    let release = () => {};
    history.hold = new Promise<void>((done) => (release = done));
    const device = await renderWithDevice({ route: ROUTE, url: NEW, role: "caretaker", fixtures: [other] });
    await userEvent.click(scanButton());
    await paste(PASTED);
    // The page is read, the history not yet: no row is shown ticked on a guess.
    await found(() => document.querySelector("[data-lab-history-wait]"));
    expect(rows()).toEqual([]);
    release();
    await expect.poll(() => rows().length).toBe(5);
    expect(ticks().filter((tick) => tick === "ticked")).toHaveLength(4);
    expect(document.querySelector("[data-scan-here] [data-scan-row]")?.textContent).toContain("Hemoglobin");
    await cancelReview();
    await device.settle();
    expect(await reports(device)).toHaveLength(1);

    // The read fails: the review opens, and says that nothing was checked against what is here.
    history.hold = null;
    history.fail = true;
    await userEvent.click(scanButton());
    await paste(PASTED);
    await expect.poll(() => rows().length).toBe(5);
    expect(document.querySelector("[data-scan-lead]")?.textContent).toContain("Couldn't check");
  });
});

describe("a list of past results under a table", () => {
  test("stands under the ticked rows, unticked for a reason said once, each row with its day, and no Tick all", async () => {
    await renderWithDevice({ route: ROUTE, url: NEW, role: "caretaker", fixtures: [] });
    await userEvent.click(scanButton());
    await paste(
      "Collected: 12/03/2026\nTest\tResult\tUnits\nSodium\t139\tmmol/L\nPast values for Sodium\n2026-09-02\n138 mmol/L\n2026-06-17\n141 mmol/L",
    );
    await expect.poll(ticks).toEqual(["ticked", "unticked", "unticked"]);
    const closer = await found(() => document.querySelector("[data-scan-part='others']"));
    expect(closer.querySelectorAll("[data-scan-row]")).toHaveLength(2);
    expect(closer.querySelector("[data-scan-reason]")).not.toBeNull();
    // Away from its date's heading, a row says its day.
    expect(closer.querySelectorAll("[data-scan-row] [data-scan-tag]")).toHaveLength(2);
    expect(document.querySelector("[data-scan-tick-all]")).toBeNull();
  });
});

describe("a printed result nobody could read", () => {
  test("stands in the last section, asking nothing; given its value and ticked, it is saved on the report's day", async () => {
    const device = await renderWithDevice({ route: ROUTE, url: NEW, role: "caretaker", fixtures: [] });
    await userEvent.click(scanButton());
    await pickPdf(
      madeUpPdf([
        sheet(
          ["Collected: 12/03/2026"],
          HEAD,
          ["Sodium", "140", "mmol/L", "135 - 145"],
          ["Potassium", "", "mmol/L", "3.5 - 5.1"],
        ),
      ]),
    );
    const others = await found(() => document.querySelector<HTMLDetailsElement>('[data-scan-part="others"]'));
    expect([others.open, others.textContent.includes("Potassium"), primary()]).toEqual([
      false,
      true,
      "Add 1 result",
    ]);
    expect(document.querySelector("[data-scan-need-look], [data-scan-ask]")).toBeNull();
    await userEvent.click(page.elementLocator(await found(() => others.querySelector("summary"))));
    await userEvent.click(page.getByRole("checkbox", { name: /Potassium/ }));
    const add = await found(() =>
      others.querySelector<HTMLElement>("[data-scan-box='result'], [data-scan-add='result']"),
    );
    if (add.matches("button")) await userEvent.click(page.elementLocator(add));
    await userEvent.fill(
      page.elementLocator(await found(() => others.querySelector<HTMLElement>("[data-scan-box='result']"))),
      "4.1",
    );
    await userEvent.click(page.elementLocator(others).getByRole("button", { name: "Done" }));
    await userEvent.click(save(2));
    await expect
      .poll(async () => (await reports(device))[0]?.results?.map(({ name, value }) => [name, value]))
      .toEqual([
        ["Sodium", 140],
        ["Potassium", 4.1],
      ]);
    expect((await reports(device)).map(({ at }) => at.slice(0, 10))).toEqual(["2026-12-03"]);
  });
});

describe("a value read but not surely", () => {
  test("is asked over its printed line: as read is an answer that ticks the row, and the count at the foot goes", async () => {
    const device = await renderWithDevice({ route: ROUTE, url: NEW, role: "caretaker", fixtures: [] });
    await userEvent.click(scanButton());
    // A range in words nobody knows: it may be right.
    await paste(
      "Collected: 12/03/2026\nTest\tResult\tUnits\tReference range\nSodium\t139\tmmol/L\t135 - 145\nFerritin\t88\tng/mL\tsee the note",
    );
    const asked = await found(() => document.querySelector<HTMLElement>("[data-scan-ask$='-rangeText']"));
    expect(ticks()).toEqual(["ticked"]);
    expect(asked.querySelector("[data-scan-strip=words]")?.textContent).toContain("Ferritin");
    await userEvent.click(
      page.elementLocator(asked).getByRole("button", { name: "see the note", exact: true }),
    );
    await expect.poll(ticks).toEqual(["ticked", "ticked"]);
    expect(document.querySelector("[data-scan-need-look]")).toBeNull();
    await userEvent.click(save(2));
    await expect
      .poll(async () => (await reports(device))[0]?.results?.find(({ name }) => name === "Ferritin"))
      .toEqual({
        name: "Ferritin",
        value: 88,
        unit: "ng/mL",
        rangeText: "see the note",
      });
  });
});

describe("a long report", () => {
  test("of thirty results with three in doubt asks those three, under the rest, and leaves out what isn't answered", async () => {
    const device = await renderWithDevice({ route: ROUTE, url: NEW, role: "caretaker", fixtures: [] });
    await userEvent.click(scanButton());
    const values = Array.from({ length: 30 }, (_, i) => (i % 10 === 4 ? `${i}.200` : `${i + 20}`));
    await paste(
      `Collected: 12/03/2026\nTest\tResult\tUnits\n${values.map((value, i) => `Analyte ${i + 1}\t${value}\tmg/dL`).join("\n")}`,
    );
    const left = () => document.querySelector("[data-scan-need-look]")?.getAttribute("data-scan-need-look");
    await expect.poll(left).toBe("3");
    expect(document.querySelectorAll("[data-scan-ask]")).toHaveLength(1);
    // Those read clearly stand open, none under a fold.
    await expect.poll(() => rows().filter((row) => row.checkVisibility()).length).toBe(27);
    await userEvent.click(page.getByRole("button", { name: "4,200", exact: true }));
    await expect.poll(left).toBe("2");
    await userEvent.click(save(28));
    await expect.poll(async () => (await reports(device))[0]?.results?.length).toBe(28);
    const [report] = await reports(device);
    expect(report?.results?.find(({ name }) => name === "Analyte 5")).toEqual({
      name: "Analyte 5",
      value: 4200,
      unit: "mg/dL",
    });
    expect(report?.results?.some(({ name }) => name === "Analyte 15")).toBe(false);
  });

  test("of 25 pages is read to page 20, gives that page's rows, and says so", async () => {
    await renderWithDevice({ route: ROUTE, url: NEW, role: "caretaker", fixtures: [] });
    const lines = () => rows().map((row) => row.textContent);
    await userEvent.click(scanButton());
    await pickPdf(madeUpLongLabPdf(25));
    await expect.poll(() => rows().length).toBe(20);
    expect(lines().at(-1)).toMatch(/Analyte 20.*29.*mg\/dL/);
    expect(document.querySelector("[data-scan-review]")?.textContent).toContain("of 25 pages");
  });

  test("its other pages are read from the check: their rows come last, each tick and the day stay, and all are saved", async () => {
    const device = await renderWithDevice({ route: ROUTE, url: NEW, role: "caretaker", fixtures: [] });
    await userEvent.click(scanButton());
    await pickPdf(madeUpLongLabPdf(23));
    await expect.poll(() => rows().length).toBe(20);
    await typeDay("scan-day", "2026-12-03");
    await expect.poll(ticks).toEqual(Array(20).fill("ticked"));
    const tick = await found(() => rows()[1]?.querySelector<HTMLElement>("input[type=checkbox]"));
    await userEvent.click(page.elementLocator(tick));
    await expect.poll(() => ticks()[1]).toBe("unticked");
    const button = await found(() => document.querySelector<HTMLElement>("[data-paper-read-on]"));
    expect(button.textContent).toContain("Read the other 3 pages");
    await userEvent.click(page.elementLocator(button));
    await expect.poll(() => rows().length).toBe(23);
    expect(ticks()).toEqual(["ticked", "unticked", ...Array<string>(21).fill("ticked")]);
    expect(rows().at(-1)?.textContent).toContain("Analyte 23");
    const line = document.querySelector("[data-paper-pages-line]")?.textContent;
    expect(line).toBe("Read all 23 pages. 3 more found.");
    expect(document.querySelector("[data-paper-read-on]")).toBeNull();
    await userEvent.click(save(22));
    await expect
      .poll(async () => (await reports(device)).map(({ results, day }) => [results?.length, day]))
      .toEqual([[22, "2026-12-03"]]);
    await toldOfSave();
  });
});

describe("the file a report was picked from", () => {
  beforeEach(forgetDeviceFiles);
  afterEach(async () => {
    vi.unstubAllEnvs();
    await forgetDeviceFiles();
  });
  const held = async () => (await waiting(TEST_USER.id)).map(({ name, target }) => [name, target]);
  const entryIds = async (device: Device) =>
    (
      await device.query<{ id: string }>(
        "SELECT id FROM timeline_entry WHERE kind = 'labResults' AND deleted_at IS NULL",
        [],
      )
    ).map(({ id }) => id);

  test("is kept in this entry's Files with the results, as in Jot, and the one Undo takes both off the entry, which stays", async () => {
    const device = await renderWithDevice({ route: ROUTE, url: NEW, role: "caretaker", fixtures: [] });
    await userEvent.click(scanButton());
    await pickPdf(madeUpLabPdf(TABLE));
    await expect.poll(() => rows().length).toBe(6);
    expect((await found(keepSwitch)).checked).toBe(true);
    expect(await held()).toEqual([]);
    await userEvent.click(save(6));
    await expect.poll(held).toHaveLength(1);
    const ids = await entryIds(device);
    expect(ids).toHaveLength(1);
    expect(await held()).toEqual([["report.pdf", { entryId: ids[0] }]]);
    const line = await found(() => document.querySelector<HTMLElement>("[data-labs-scanned]"));
    expect(line.textContent).toContain("Document kept in Files");
    await userEvent.click(page.getByRole("button", { name: common.text.kit.undo, exact: true }));
    await expect.poll(held).toEqual([]);
    await expect.poll(async () => (await reports(device)).map(({ results }) => results)).toEqual([null]);
  });

  test("is kept on the entry in hand, stored while its page is open, where every row goes to another date's report", async () => {
    const device = await renderWithDevice({ route: ROUTE, url: NEW, role: "caretaker", fixtures: [] });
    await userEvent.click(scanButton());
    await pickPdf(madeUpLabPdf(TABLE));
    await expect.poll(() => rows().length).toBe(6);
    await userEvent.click(await found(keepSwitch));
    await userEvent.click(save(6));
    await expect.poll(() => shown().length).toBe(6);
    const [mine] = await entryIds(device);
    await toldOfSave();
    clearToasts();

    // Three other dates: a report each, and nothing for the entry in hand.
    await userEvent.click(scanButton());
    await pickPdf(madeUpLabPdf("L32DatesPdf"));
    await expect.poll(() => rows().length).toBe(10);
    await userEvent.click(save(10));
    await expect.poll(held).toHaveLength(1);
    expect(await entryIds(device)).toHaveLength(4);
    expect(await held()).toEqual([["report.pdf", { entryId: mine }]]);
    await toldOfSave();
  });

  test("isn't kept once switched off; pasted words and the demo have no switch", async () => {
    const device = await renderWithDevice({ route: ROUTE, url: NEW, role: "caretaker", fixtures: [] });
    await userEvent.click(scanButton());
    await paste(PASTED);
    await expect.poll(() => rows().length).toBeGreaterThan(0);
    expect(keepSwitch()).toBeNull();
    await cancelReview();

    vi.stubEnv("APP_ENV", "demo");
    await userEvent.click(scanButton());
    await pickPdf(madeUpLabPdf(TABLE));
    await expect.poll(() => rows().length).toBe(6);
    expect(keepSwitch()).toBeNull();
    await cancelReview();
    vi.unstubAllEnvs();

    await userEvent.click(scanButton());
    await pickPdf(madeUpLabPdf(TABLE));
    await expect.poll(() => rows().length).toBe(6);
    await userEvent.click(await found(keepSwitch));
    await expect.poll(() => keepSwitch()?.checked).toBe(false);
    await userEvent.click(save(6));
    await expect.poll(async () => (await reports(device))[0]?.results?.length).toBe(6);
    const line = await found(() => document.querySelector<HTMLElement>("[data-labs-scanned]"));
    expect(line.textContent).not.toContain("Files");
    expect(await held()).toEqual([]);
  });
});

describe("a report with a page that is a picture", () => {
  const typedPage = sheet(
    HEAD,
    ["Sodium", "139", "mmol/L", "135 - 145"],
    ["Glucose", "92", "mg/dL", "70 - 99"],
  );
  const letter = sheet(["Dear reader,"], ["The pages behind this one are for you."]);
  const missed = "1 page is a picture and couldn't be read here.";

  test("the review of its typed pages says so; a typed letter over scanned results reads as nothing, and says a page wasn't read", async () => {
    await renderWithDevice({ route: ROUTE, url: NEW, role: "caretaker", fixtures: [] });
    await userEvent.click(scanButton());
    await pickPdf(madeUpPdf([typedPage, [wholePage()]]));
    await expect.poll(() => rows().length).toBe(2);
    expect(document.querySelector("[data-scan-lead]")?.textContent).toContain(missed);
    await cancelReview();

    await userEvent.click(scanButton());
    const said = () =>
      document.querySelector("[data-scan-screen] [role=alert], [data-scan-said] [role=alert]")?.textContent;
    expect(said() ?? "").toBe("");
    await pickPdf(madeUpPdf([letter, [wholePage()]]));
    await expect.poll(said).toContain(missed);
  });
});

describe("Scan report, in the phone app", () => {
  /** A photo of a made-up report, as the phone's reader gives it. */
  const photoOf = async (
    id: string,
    said: (text: string) => string = (text) => text,
    input = "[data-scan-photo]",
    pdf?: string,
  ) => {
    const printed = LAB_PAGES.find((one) => one.id === id)!.lines;
    capture.still = {
      lines: photographed(printed, 0.1, 0.0002).map((line) => ({ ...line, text: said(line.text) })),
      barcodes: [],
      pages: 1,
      pagesRead: 1,
    };
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 40;
    canvas.getContext("2d")!.fillRect(0, 0, 40, 40);
    const files = new DataTransfer();
    files.items.add(
      pdf
        ? new File([madeUpLabPdf(id)], pdf, { type: "application/pdf" })
        : new File([encoded(canvas)], "photo.png", { type: "image/png" }),
    );
    const field = await found(() => document.querySelector<HTMLInputElement>(input));
    field.files = files.files;
    field.dispatchEvent(new Event("change", { bubbles: true }));
    await found(() => document.querySelector("[data-scan-taken]"));
  };
  const inScan = (name: string) =>
    page
      .elementLocator(document.querySelector("[data-scan-screen]")!)
      .getByRole("button", { name, exact: true });
  const inJot = () =>
    scansNow()
      .filter((one) => one.found)
      .map((one) => one.as);
  /** The frame offers Jot, and the entry's scanner is open. */
  const openOffered = async () => {
    onTestFinished(offerQuickEntry(true));
    onTestFinished(dropWaitingScans);
    onTestFinished(closeQuickEntry);
    onPhone();
    const device = await renderWithDevice({ route: ROUTE, url: NEW, role: "caretaker", fixtures: [] });
    await userEvent.click(page.getByRole("button", { name: "Scan", exact: true }));
    return device;
  };

  // The user, 2026-12-24: "realistically done, scan another should work no matter where it is opened from".
  test("the PDF leads and is a file of its own, a picture the person has is read like a photo taken, and another page of the same day's report grows the one report, which still goes into this entry", async () => {
    await openOffered();
    await expect.element(inScan("Choose PDF")).toBeVisible();
    // Nothing is read or kept yet, so there is nothing to be done with.
    expect(inScan("Done").query()).toBeNull();
    // Asked for with a picture too, a phone opens a menu of photos before its files.
    const pdf = await found(() => document.querySelector<HTMLInputElement>("[data-scan-file]"));
    expect(pdf.accept).toBe("application/pdf");
    await photoOf(TABLE, undefined, "[data-scan-picture]");
    // The next page may be a PDF as well.
    await userEvent.click(inScan("Done, scan another"));
    await expect.element(inScan("Choose PDF")).toBeVisible();
    await expect.poll(() => document.querySelectorAll("[data-scan-kept]").length).toBe(1);
    expect(inJot()).toEqual(["labResults"]);
    await photoOf("L03OtherOrderPdf");
    // Still one, with both pages' results.
    expect(document.querySelectorAll("[data-scan-kept]").length).toBe(0);
    await userEvent.click(inScan("Done"));
    await expect.poll(() => rows().length).toBeGreaterThan(6);
    expect(inJot()).toEqual([]);
    expect(quickEntryIsOpen()).toBe(false);
  });

  test("a report scanned in two PDFs keeps both in this entry's Files by the one switch, and the one Undo takes both off", async () => {
    await forgetDeviceFiles();
    onTestFinished(() => forgetDeviceFiles());
    const device = await openOffered();
    await photoOf(TABLE, undefined, "[data-scan-file]", "first.pdf");
    await userEvent.click(inScan("Done, scan another"));
    await photoOf("L03OtherOrderPdf", undefined, "[data-scan-file]", "second.pdf");
    await userEvent.click(inScan("Done"));
    await expect.poll(() => rows().length).toBeGreaterThan(6);
    expect((await found(keepSwitch)).checked).toBe(true);
    await userEvent.click(page.elementLocator(await found(() => document.querySelector("[data-scan-save]"))));
    const held = async () => (await waiting(TEST_USER.id)).map(({ name }) => name);
    await expect.poll(held).toEqual(["first.pdf", "second.pdf"]);
    expect(await reports(device)).toHaveLength(1);
    await toldOfSave();
    await userEvent.click(page.getByRole("button", { name: common.text.kit.undo, exact: true }));
    await expect.poll(held).toEqual([]);
  });

  // The whole-diff review, 2026-12-24: a kept report looked at and worked on in Jot lost that work to the next
  // page (the line grew and its rows were read afresh), and to Done (the one line was opened fresh here).
  const workOnKept = async () => {
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector<HTMLElement>("[data-scan-kept]"))),
    );
    const review = await found(() => document.querySelector<HTMLElement>("[data-scan-review]"));
    const first = await found(() =>
      review.querySelector<HTMLInputElement>("[data-scan-row] input[type=checkbox]"),
    );
    const was = first.checked;
    await userEvent.click(page.elementLocator(first));
    await expect.poll(() => first.checked).toBe(!was);
    await userEvent.click(page.elementLocator(review).getByRole("button", { name: "Cancel", exact: true }));
    await found(() => document.querySelector("[data-scan-screen]"));
  };
  const keptRows = () => scansNow().find((one) => one.found && !one.added && !one.removed)?.kept;

  test("a kept report worked on in its check keeps that work when another page comes: the page is a line of its own", async () => {
    await openOffered();
    await photoOf(TABLE);
    await userEvent.click(inScan("Done, scan another"));
    await workOnKept();
    const before = keptRows();
    expect(before?.labResults?.length).toBeGreaterThan(0);
    await photoOf("L03OtherOrderPdf");
    await userEvent.click(inScan("Done, scan another"));
    expect(keptRows()).toEqual(before);
    expect(inJot()).toEqual(["labResults", "labResults"]);
  });

  test("Done with one kept report that was worked on opens it in Jot as it was left, never afresh here", async () => {
    await openOffered();
    await photoOf(TABLE);
    await userEvent.click(inScan("Done, scan another"));
    await workOnKept();
    const before = keptRows();
    await userEvent.click(inScan("Done"));
    await waitUntil(() => !document.querySelector("[data-scan-screen]"), "the scan to close");
    expect(quickEntryIsOpen()).toBe(true);
    expect(inJot()).toEqual(["labResults"]);
    expect(keptRows()).toEqual(before);
  });

  test("a report of another day is a second one: both wait in Jot, which opens over the entry", async () => {
    await openOffered();
    await photoOf(TABLE);
    await userEvent.click(inScan("Done, scan another"));
    // The same made-up report, as collected two weeks before.
    await photoOf(TABLE, (text) =>
      text.replace("12/03/2026", "11/19/2026").replace("12/04/2026", "11/20/2026"),
    );
    await userEvent.click(inScan("Done"));
    await waitUntil(() => !document.querySelector("[data-scan-screen]"), "the scan to close");
    expect(rows()).toEqual([]);
    expect(inJot()).toEqual(["labResults", "labResults"]);
    expect(quickEntryIsOpen()).toBe(true);
  });

  test("a photo of a report, held neither square nor flat, gives the review its rows, each with its printed line, and saves them", async () => {
    onPhone();
    const device = await renderWithDevice({ route: ROUTE, url: NEW, role: "caretaker", fixtures: [] });
    await userEvent.click(page.getByRole("button", { name: "Scan", exact: true }));
    // What the phone's reader gives for the picture: the made-up report's lines, each where the photo shows it.
    const report = LAB_PAGES.find((one) => one.id === TABLE)!;
    capture.still = {
      lines: photographed(report.lines, 0.1, 0.0002),
      barcodes: [],
      pages: 1,
      pagesRead: 1,
    };
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 40;
    canvas.getContext("2d")!.fillRect(0, 0, 40, 40);
    const files = new DataTransfer();
    files.items.add(new File([encoded(canvas)], "photo.png", { type: "image/png" }));
    const input = await found(() => document.querySelector<HTMLInputElement>("[data-scan-photo]"));
    input.files = files.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));

    await expect.poll(ticks).toEqual(Array.from({ length: 6 }, () => "ticked"));
    // Just taken, it was only to read: nothing offers to keep it.
    expect(keepSwitch()).toBeNull();
    expect(capture.read).toEqual(["picture"]);
    // The camera never started: a report is a whole page, read from a photo.
    expect(capture.starts).toBe(0);
    expect((await opened(0)).textContent).toContain("Sodium 131 L mmol/L 135 - 145");
    expect(await reports(device)).toEqual([]);
    await userEvent.click(save(6));
    await expect.poll(async () => (await reports(device))[0]?.results?.length).toBe(6);
    expect((await reports(device))[0]?.results?.[0]).toMatchObject({
      name: "Sodium",
      value: 131,
      flag: "low",
    });
  });
});

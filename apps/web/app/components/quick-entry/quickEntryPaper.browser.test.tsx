import type { PaperToSort } from "~/lib/paperwork/paperSorted";
import type * as PaperReading from "~/lib/paperwork/readPaper";
import type { PaperReaders } from "~/lib/paperwork/sortPaper";
import type { DeviceOptions } from "../../../test/device";

import { scan } from "@caretook/data/i18n";
import { GROUP_TEXT_LIMIT } from "@caretook/data/domain";
import { SCAN_LABELS } from "@caretook/data/scan-labels";
import { LAB_PAGES } from "@caretook/data/scan-lab-pages";
import { PAPERS } from "@caretook/data/scan-papers";
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearFlagOverrides, setFlagOverride } from "~/lib/app-shell/flags";
import { clearRecentActions } from "~/lib/app-shell/recentActions";
import { closeQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { forgetUserData } from "~/lib/auth/forgetUserData";
import { forgetDeviceFiles, waiting } from "~/lib/documents/deviceFiles";
import { paperSorted } from "~/lib/paperwork/paperSorted";
import { dropWaitingScans, scansNow } from "~/lib/scan/waitingScans";
import { LIST, MEDICATION_ROUTES, world } from "~/routes/app/groups/medications/medicationWorld";
import { drawnJpeg } from "~/routes/app/groups/profile/documentsWorld";
import { renderWithDevice } from "../../../test/device";
import { fx, recipientDocument, recipientDocumentText, TEST_USER } from "../../../test/fixtures";
import { found, waitUntil } from "../../../test/found";
import { madeUpLabPdf } from "../../../test/madeUpLabPdf";
import { madeUpPaperPdf } from "../../../test/madeUpPaperPdf";
import { madeUpPdf } from "../../../test/madeUpPdf";
import { scanClock } from "../../../test/scanClock";
import { capture, onPhone } from "../../../test/standInCapture";
import { changePage, withPageChange } from "./pageChange.fixture";

vi.mock("@capacitor/core", () => import("../../../test/standInCapture"));
vi.mock("@capacitor/app", () => import("../../../test/standInCapture"));
vi.mock("capacitor-secure-storage-plugin", () => import("../../../test/emptyKeychain"));
// The phone's SQLite: the browser's, which has the same class.
vi.mock("@powersync/capacitor", async () => ({
  PowerSyncDatabase: (await import("@powersync/web")).PowerSyncDatabase,
}));

/** A paper's files are read once `wait` is done; `out` is this test's readings that haven't ended. */
const reads = vi.hoisted(() => ({ wait: Promise.resolve(), out: new Set<object>() }));
vi.mock("~/lib/paperwork/readPaper", async (original) => {
  const real = await original<typeof PaperReading>();
  return {
    ...real,
    readPaper: async (...of: Parameters<typeof real.readPaper>) => {
      // The set as it is now: one that ends in a later test leaves that test's alone.
      const { out } = reads;
      out.add(of);
      try {
        await reads.wait;
        return await real.readPaper(...of);
      } finally {
        out.delete(of);
      }
    },
  };
});
// A long paper is sorted here, not in its worker, which unbuilt loads every module anew (sortPaper's own test has it).
vi.mock("~/lib/paperwork/sortPaper", () => ({
  sortPaper: (still: PaperToSort["still"], { paperOf }: PaperReaders) =>
    Promise.resolve(paperSorted(still, paperOf)),
}));

// A paper from a visit or a stay put into Jot: told as one by itself, checked and saved with its files, read
// another way and back with none lost, chosen as several photos from the scanner's kinds, and nothing of it
// with the flag off. What a paper reads as is the rules' own tests'; its check has its own. All made up.

const open = async (options: Partial<DeviceOptions> = {}) => {
  const device = await renderWithDevice({
    route: withPageChange(MEDICATION_ROUTES),
    url: LIST,
    frame: true,
    role: "caretaker",
    // Its files stay on the device, where the test counts them.
    connected: false,
    fixtures: [world()],
    ...options,
  });
  await userEvent.click(page.getByRole("button", { name: "Jot", exact: true }));
  await expect.element(page.getByRole("dialog", { name: "Jot" })).toBeVisible();
  const papers = () =>
    device.query<{ id: string; title: string | null }>(
      "SELECT id, title FROM timeline_entry WHERE kind = 'paperwork' AND deleted_at IS NULL",
    );
  return { device, papers };
};
const give = (input: HTMLInputElement, files: readonly File[]) => {
  const chosen = new DataTransfer();
  for (const file of files) chosen.items.add(file);
  input.files = chosen.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
};
const stayPdf = () => new File([madeUpPaperPdf()], "discharge.pdf", { type: "application/pdf" });
/** A paper that names no medicine and nobody. */
const plainPdf = () =>
  new File([madeUpPdf([[{ x: 0, top: 0, text: "Rest and drink water." }]])], "plain.pdf", {
    type: "application/pdf",
  });
const pickPdf = async () =>
  give(await found(() => document.querySelector<HTMLInputElement>("[data-quick-file-input]")), [stayPdf()]);
const pickPlain = async () =>
  give(await found(() => document.querySelector<HTMLInputElement>("[data-quick-file-input]")), [plainPdf()]);
/** Drops a file on Jot's box, which takes files once it knows what this phone reads. */
const dropFile = async (file: File) => {
  const button = await found(() =>
    document.querySelector("[role=dialog] [data-scan-button=scan], dialog [data-scan-button=scan]"),
  );
  const dataTransfer = new DataTransfer();
  dataTransfer.items.add(file);
  button
    .closest("[data-quick-entry]")!
    .dispatchEvent(new DragEvent("drop", { dataTransfer, bubbles: true, cancelable: true }));
};
const drop = async (name: string) =>
  dropFile(new File([await drawnJpeg(320, 200)], name, { type: "image/jpeg" }));
const LABEL = SCAN_LABELS.find((one) => one.id === "A")!;
const all = () => [...document.querySelectorAll<HTMLElement>("[data-quick-line]")];
const lines = () => all().map((one) => one.dataset.quickLine);
const under = () => all()[0]?.querySelector("[data-scan-item-under]")?.textContent ?? "";
const review = () => document.querySelector<HTMLElement>("[data-scan-review]");
const openLine = async () => {
  await userEvent.click(
    page.elementLocator(
      await found(() => all()[0]?.querySelector<HTMLButtonElement>("[data-scan-item-open]:enabled")),
    ),
  );
  await found(review);
};
const readAs = async (kind: string) => {
  await userEvent.click(
    page.elementLocator(await found(review)).getByRole("button", { name: /^Read it another way/ }),
  );
  await userEvent.click(page.getByRole("menuitemradio", { name: kind, exact: true }));
};
const save = async () => {
  await userEvent.click(
    page.elementLocator(await found(() => document.querySelector<HTMLButtonElement>("[data-scan-save]"))),
  );
  await expect.poll(lines).toEqual(["added"]);
};
/** Files waiting for a paper; one whose save was undone only waits for the server to say the paper is gone. */
const filesHeld = async () => (await waiting(TEST_USER.id)).filter((file) => !file.undone).length;

beforeEach(async () => {
  capture.reset();
  scanClock();
  setFlagOverride("paperwork", true);
  await forgetDeviceFiles();
});
afterEach(async () => {
  reads.wait = Promise.resolve();
  // One a test never let end is no other test's.
  reads.out = new Set();
  clearFlagOverrides();
  clearRecentActions();
  closeQuickEntry();
  dropWaitingScans();
  await forgetDeviceFiles();
});

/** What `act` starts reading isn't read until what this gives back is called. */
const holdReading = async (act: () => void | Promise<void>) => {
  let go = () => {};
  reads.wait = new Promise((done) => (go = done));
  await act();
  return () => {
    reads.wait = Promise.resolve();
    go();
  };
};
/** The page changes with the reading of what `act` did still under way; what this gives back lets it end. */
const leaveReading = async (to: string, act: () => void | Promise<void>) => {
  const go = await holdReading(act);
  changePage(to);
  await waitUntil(() => !document.querySelector("[data-quick-entry]"), "Jot closed");
  // Any file asked for from here on is read at once.
  reads.wait = Promise.resolve();
  return go;
};
/** Some sheets of a hospital's table, as a file of its own. */
const sheet = (name: string, ...at: number[]) =>
  new File([madeUpPaperPdf("DischargeTable", at)], name, { type: "application/pdf" });
const addToPaper = async (one: File) =>
  give(await found(() => document.querySelector<HTMLInputElement>('[data-paper-input="pdf"]')), [one]);
/** The scanner started from Jot, its camera on. */
const startScanner = async () => {
  await userEvent.click(page.getByRole("button", { name: "Scan a label, a list or a report" }));
  await expect.poll(() => capture.running).toBe(true);
};
/** The scanner's chooser of a paper's files, from its kinds. */
const openChooser = async () => {
  // The kinds stand behind "Change" once the camera has named what it sees.
  await expect.poll(() => (capture.show(LABEL), !!document.querySelector("[data-scan-kind]"))).toBe(true);
  await userEvent.click(
    page.elementLocator(await found(() => document.querySelector("[data-scan-screen]"))).getByRole("button", {
      name: "Change",
      exact: true,
    }),
  );
  (
    await found(() => document.querySelector<HTMLInputElement>('input[name="scan-kind"][value="paper"]'))
  ).click();
  return found(() => document.querySelector<HTMLElement>("[data-paper-choose]"));
};
/** A paper chosen from the scanner, which closes on it. */
const choosePaper = async () => {
  await startScanner();
  const chooser = await openChooser();
  give(chooser.querySelector<HTMLInputElement>('[data-paper-input="pdf"]')!, [sheet("chosen.pdf", 2)]);
  await userEvent.click(
    page.elementLocator(await found(() => document.querySelector("[data-paper-read]:enabled"))),
  );
  await waitUntil(() => !document.querySelector("[data-paper-choose]"), "the chooser closed");
};
const openSheet = async () => {
  await open();
  give(await found(() => document.querySelector<HTMLInputElement>("[data-quick-file-input]")), [
    sheet("first.pdf", 0),
  ]);
  await expect.poll(lines).toEqual(["paperwork"]);
  await openLine();
};

describe("a paper in Jot", () => {
  test("a PDF of a hospital stay is one Paperwork line, saved with its file, read as a list and back, or with Keep this document off, and Undo brings the line back", async () => {
    const { device, papers } = await open();
    const medicines = async () =>
      (await device.query("SELECT id FROM medication WHERE deleted_at IS NULL")).length;
    const before = await medicines();
    const undo = async () => {
      await userEvent.click(
        page.elementLocator(await found(() => all()[0])).getByRole("button", { name: "Undo" }),
      );
      await expect.poll(lines).toEqual(["paperwork"]);
      expect(await papers()).toEqual([]);
      expect(await filesHeld()).toBe(0);
      await expect.poll(medicines).toBe(before);
    };
    await pickPdf();
    await expect.poll(lines).toEqual(["paperwork"]);
    expect(under()).toContain("PDF");
    expect(await papers()).toEqual([]);
    await openLine();
    await save();
    expect(await papers()).toMatchObject([{ title: "Discharge Instructions" }]);
    expect(await filesHeld()).toBe(1);
    await undo();

    // Read as a list and back, the paper has its file, and what was typed of it.
    await openLine();
    const title = () => page.elementLocator(review()!).getByRole("textbox", { name: "Title" });
    await userEvent.fill(title(), "Home from Cedar Hill");
    await readAs("Medication list");
    await waitUntil(() => !!review() && !document.querySelector("[name=paper-title]"), "the list's check");
    await readAs("Paperwork");
    await found(() => document.querySelector("[name=paper-title]"));
    await expect.element(title()).toHaveValue("Home from Cedar Hill");
    await save();
    expect(await papers()).toMatchObject([{ title: "Home from Cedar Hill" }]);
    expect(await filesHeld()).toBe(1);
    await undo();

    // With Keep this document off, only what is ticked is saved.
    await openLine();
    const keep = await found(() => document.querySelector<HTMLInputElement>("[data-keep-document]"));
    expect(keep.checked).toBe(true);
    await userEvent.click(keep);
    // The paper's own title goes with it: nothing would hold it.
    await waitUntil(() => !document.querySelector("[name=paper-title]"), "no title to fill");
    await save();
    expect(await papers()).toEqual([]);
    expect(await filesHeld()).toBe(0);
    expect(await medicines()).toBeGreaterThan(before);
    await undo();
  });

  test("on the phone its own reader reads on, page by page, till Stop; no other reading of the paper has those pages", async () => {
    onPhone();
    const pages = Array.from({ length: 34 }, (_, i) =>
      i === 0
        ? [
            "Discharge Instructions",
            "Medications to take at home",
            "Metoprolol 25 mg tablet - 1 tablet daily",
          ]
        : i === 20
          ? ["Medications to take at home", "Amlodipine 5 mg tablet - 1 tablet daily"]
          : [`A made-up page of advice, number ${i + 1}.`],
    );
    // Past the 20th the file has no words of its own, so the phone's reader takes those pages.
    const file = madeUpPdf(
      pages.map((lines, at) =>
        at < 20 ? lines.map((text, down) => ({ x: 40, top: 40 + down * 30, text })) : [],
      ),
    );
    let release = () => {};
    capture.pdfPages = pages;
    capture.pageWait = new Promise((done) => (release = done));
    await open();
    await dropFile(new File([file], "packet.pdf", { type: "application/pdf" }));
    await expect.poll(lines).toEqual(["paperwork"]);
    await openLine();
    const line = () => document.querySelector("[data-paper-pages-line]")?.textContent;
    const press = async (name: string) =>
      userEvent.click(page.elementLocator(await found(() => document.querySelector(`[data-paper-${name}]`))));
    await press("read-on");
    await expect
      .poll(() => document.querySelector<HTMLElement>("[data-paper-page]")?.dataset.paperPage)
      .toBe("21");
    await press("stop");
    release();
    // The page in hand is kept.
    await expect.poll(() => review()?.textContent).toContain("Amlodipine");
    expect(line()).toContain("21 of 34");
    await readAs("Medication list");
    await waitUntil(() => !document.querySelector("[data-paper-kept]"), "the list's check");
    expect(scansNow()[0]?.found?.text).toContain("Metoprolol");
    expect(scansNow()[0]?.found?.text).not.toContain("Amlodipine");
  });

  test("where the group's search is full, the check says so while the file is kept", async () => {
    const entry = fx.paperwork({ title: "Long papers" });
    const file = recipientDocument({ kind: "entry", entryId: entry.id });
    const text = recipientDocumentText({ id: file.id, text: "a".repeat(GROUP_TEXT_LIMIT) });
    await open({ fixtures: [world(), entry, file, text] });
    await pickPdf();
    await expect.poll(lines).toEqual(["paperwork"]);
    await openLine();
    const said = () => document.querySelector("[data-search-full-line]");
    await found(said);
    await userEvent.click(await found(() => document.querySelector("[data-keep-document]")));
    await waitUntil(() => !said(), "the line gone");
  });

  test("a file taken out of the paper is in none of its other readings", async () => {
    await openSheet();
    await addToPaper(sheet("second.pdf", 1));
    const says = () => review()?.textContent;
    await expect.poll(says).toContain("Furosemide");
    await userEvent.click(
      page.elementLocator(await found(review)).getByRole("button", { name: /^Remove second\.pdf/ }),
    );
    await expect.poll(says).not.toContain("Furosemide");
    await readAs("Medication list");
    await waitUntil(() => !!review() && !document.querySelector("[name=paper-title]"), "the list's check");
    await expect.poll(says).toMatch(/metoprolol/i);
    expect(says()).not.toMatch(/furosemide/i);
  });

  test("a file taken out, or added, as the page changes and its paper is still being read: the line has the files' own rows", async () => {
    await openSheet();
    const says = () => review()?.textContent;
    const back = async () => {
      await userEvent.click(page.getByRole("button", { name: "Jot, 1 waiting", exact: true }));
      await openLine();
      await expect.poll(says).toContain("Kidney infection");
    };
    // Added, and opened again before that reading ever ends.
    await leaveReading(LIST.replace("/list", "/schedule"), () => addToPaper(sheet("second.pdf", 1)));
    await back();
    await expect.poll(says).toContain("second.pdf");
    await expect.poll(says).toContain("Furosemide");
    const go = await leaveReading(LIST, async () =>
      userEvent.click(
        page.elementLocator(await found(review)).getByRole("button", { name: /^Remove second\.pdf/ }),
      ),
    );
    // Read after the check was left, the words for its other readings are the files' own too.
    go();
    await expect.poll(() => scansNow()[0]?.found?.text).not.toMatch(/furosemide/i);
    await back();
    expect(says()).not.toMatch(/furosemide/i);
  });

  test("read as a list while a page added to it is still being read: the list has that page's medicines too", async () => {
    await openSheet();
    const go = await holdReading(() => addToPaper(sheet("second.pdf", 1)));
    await readAs("Medication list");
    go();
    await waitUntil(() => !!review() && !document.querySelector("[name=paper-title]"), "the list's check");
    await expect.poll(() => review()?.textContent).toMatch(/furosemide/i);
  });

  /** Two papers' lines, the newer one's check left for its list while a page added to it is still being read. */
  const listWaits = async (phone = false) => {
    if (phone) onPhone();
    await open();
    await (phone ? dropFile(plainPdf()) : pickPlain());
    await expect.poll(lines).toEqual(["paperwork"]);
    await (phone ? dropFile(stayPdf()) : pickPdf());
    await expect.poll(lines).toEqual(["paperwork", "paperwork"]);
    await openLine();
    const go = await holdReading(() => addToPaper(sheet("second.pdf", 1)));
    await readAs("Medication list");
    await waitUntil(() => !review(), "the check closed");
    reads.wait = Promise.resolve();
    return go;
  };
  /** That list is read, and any check it would open has had the time to. */
  const listIsRead = async (at = 0) => {
    await expect.poll(() => scansNow()[1]?.as).toBe("medicationList");
    await expect.poll(() => scansNow()[1]?.found?.readings.length).toBe(2);
    // What it opens starts within a frame of that, and has its line at work until it is there.
    for (let frame = 0; frame < 3; frame++) await new Promise(requestAnimationFrame);
    await found(() => all()[at]?.querySelector("[data-scan-item-open]:enabled"));
  };
  const paperTitle = () => document.querySelector("[name=paper-title]");
  const openPlain = async () =>
    userEvent.click(await found(() => all()[1]?.querySelector("[data-scan-item-open]:enabled")));

  test("another line opened while a list waits for its paper's new page stays open once that is read", async () => {
    const go = await listWaits();
    await openPlain();
    await found(paperTitle);
    go();
    await listIsRead();
    expect(paperTitle()).not.toBeNull();
  });

  test("another line whose check is still on its way there has its turn: the list waits as a line", async () => {
    const go = await listWaits();
    const goPlain = await holdReading(openPlain);
    go();
    await listIsRead();
    expect(review()).toBeNull();
    goPlain();
    await found(paperTitle);
  });

  test("words being typed in Jot as the list is read are not covered: the list waits as a line", async () => {
    const go = await listWaits();
    const box = await found(() => document.querySelector<HTMLTextAreaElement>("[data-quick-entry] textarea"));
    await userEvent.fill(page.elementLocator(box), "Slept well");
    go();
    await listIsRead();
    expect(review()).toBeNull();
    expect(document.activeElement).toBe(box);
  });

  test("the scanner started while a list waits stays up once that is read", async () => {
    const go = await listWaits(true);
    await startScanner();
    go();
    await listIsRead();
    expect(review()).toBeNull();
    expect(document.querySelector("[data-scan-screen]")).not.toBeNull();
  });

  test("a paper chosen while a list waits is the check that opens: the list waits as a line", async () => {
    const go = await listWaits(true);
    const goChosen = await holdReading(choosePaper);
    go();
    await listIsRead(1);
    expect(review()).toBeNull();
    goChosen();
    await found(paperTitle);
  });

  test("a chosen paper taken away while it is read holds up no other: a line read as a list opens as one", async () => {
    onPhone();
    await open();
    await dropFile(stayPdf());
    await expect.poll(lines).toEqual(["paperwork"]);
    await holdReading(choosePaper);
    reads.wait = Promise.resolve();
    await userEvent.click(
      page.elementLocator(await found(() => all()[0])).getByRole("button", { name: /^Remove/ }),
    );
    await userEvent.click(await found(() => all()[1]?.querySelector("[data-scan-item-open]:enabled")));
    await found(paperTitle);
    await readAs("Medication list");
    await waitUntil(() => !!review() && !paperTitle(), "the list's check");
  });

  test("the page changed while a list waits for its paper's new page: the line stays a paper, and Jot opened again shows no check", async () => {
    await openSheet();
    const go = await leaveReading(LIST.replace("/list", "/schedule"), async () => {
      await addToPaper(sheet("second.pdf", 1));
      await readAs("Medication list");
      await waitUntil(() => !review(), "the check closed");
    });
    await userEvent.click(page.getByRole("button", { name: "Jot, 1 waiting", exact: true }));
    await expect.poll(lines).toEqual(["paperwork"]);
    expect(reads.out.size).toBeGreaterThan(0);
    go();
    await expect.poll(() => reads.out.size).toBe(0);
    // What that reading would change comes within a few frames of its end.
    for (let frame = 0; frame < 10; frame++) await new Promise(requestAnimationFrame);
    expect(lines()).toEqual(["paperwork"]);
    expect(review()).toBeNull();
  });

  test("a file taken out, and the page changed before the rest is read again: a row ticked in it is gone with it", async () => {
    await openSheet();
    await addToPaper(sheet("second.pdf", 1, 2));
    const row = () =>
      [...document.querySelectorAll<HTMLElement>("[data-scan-row]")].find(
        (one) => one.querySelector('[data-scan-value="name"]')?.textContent === "Ceftriaxone",
      );
    await userEvent.click(await found(() => row()?.querySelector("[type=checkbox]")));
    await leaveReading(LIST.replace("/list", "/schedule"), async () =>
      userEvent.click(
        page.elementLocator(await found(review)).getByRole("button", { name: /^Remove second\.pdf/ }),
      ),
    );
    await userEvent.click(page.getByRole("button", { name: "Jot, 1 waiting", exact: true }));
    await openLine();
    await expect.poll(() => review()?.textContent).toContain("Kidney infection");
    expect(row()).toBeUndefined();
  });

  test("a file brought back, and the page changed before it is read again: its rows are as they were left", async () => {
    await openSheet();
    await addToPaper(sheet("second.pdf", 1, 2));
    const row = () =>
      [...document.querySelectorAll<HTMLElement>("[data-scan-row]")].find(
        (one) => one.querySelector('[data-scan-value="name"]')?.textContent === "Ceftriaxone",
      );
    const box = () => row()?.querySelector<HTMLInputElement>("[type=checkbox]");
    const was = (await found(box)).checked;
    await userEvent.click(await found(box));
    await expect.poll(() => box()?.checked).toBe(!was);
    await userEvent.click(
      page.elementLocator(await found(review)).getByRole("button", { name: /^Remove second\.pdf/ }),
    );
    await waitUntil(() => !row(), "the file's rows gone");
    await leaveReading(LIST.replace("/list", "/schedule"), async () =>
      userEvent.click(await found(() => document.querySelector("[data-paper-file-undo]"))),
    );
    await userEvent.click(page.getByRole("button", { name: "Jot, 1 waiting", exact: true }));
    await openLine();
    await found(box);
    expect(box()?.checked).toBe(!was);
  });

  test("on the demo, whose server refuses files, its check offers neither to keep it nor to add one, and Save adds what is ticked with no paper and no file", async () => {
    vi.stubEnv("APP_ENV", "demo");
    onTestFinished(() => void vi.unstubAllEnvs());
    const { device, papers } = await open();
    const medicines = async () =>
      (await device.query("SELECT id FROM medication WHERE deleted_at IS NULL")).length;
    const before = await medicines();
    await pickPdf();
    await expect.poll(lines).toEqual(["paperwork"]);
    await openLine();
    const check = await found(review);
    expect(check.querySelector("[data-keep-document], [data-paper-files]")).toBeNull();
    await save();
    expect(await medicines()).toBeGreaterThan(before);
    expect(await papers()).toEqual([]);
    expect(await filesHeld()).toBe(0);
  });

  test("on the demo a paper with nothing to add is never said to be kept, and asks no day and offers no Save: Close ends it", async () => {
    vi.stubEnv("APP_ENV", "demo");
    onTestFinished(() => void vi.unstubAllEnvs());
    await open();
    await pickPlain();
    await expect.poll(lines).toEqual(["paperwork"]);
    await openLine();
    const check = await found(review);
    // What is on screen: a closed dialog's words are in the page too.
    expect(check.innerText).toContain("The file and its text aren't saved.");
    expect(check.innerText).not.toMatch(/\bkept\b|keep the document/i);
    expect(check.textContent).not.toMatch(/\btick\b/i);
    expect(check.querySelector("[data-scan-save], [name^=paper-day]")).toBeNull();
    await userEvent.click(page.elementLocator(check).getByRole("button", { name: "Close", exact: true }));
    await expect.poll(review).toBeNull();
  });

  test("on the demo, Save with rows to tick and none ticked says to tick something", async () => {
    vi.stubEnv("APP_ENV", "demo");
    onTestFinished(() => void vi.unstubAllEnvs());
    await open();
    await pickPdf();
    await expect.poll(lines).toEqual(["paperwork"]);
    await openLine();
    const ticked = () =>
      document.querySelector<HTMLElement>('[data-scan-row="ticked"] [type="checkbox"]:checked');
    for (let box = await found(ticked); box; box = ticked()!) {
      const left = document.querySelectorAll('[data-scan-row="ticked"]').length;
      await userEvent.click(box);
      await expect
        .poll(() => document.querySelectorAll('[data-scan-row="ticked"]').length)
        .toBeLessThan(left);
    }
    await userEvent.click(await found(() => document.querySelector("[data-scan-save]")));
    await expect.element(page.getByText("Tick something", { exact: false })).toBeVisible();
  });

  test.each([
    ["nothing new says nothing of ticking", "Twice a day with meals.", false],
    ["new directions says to tick something", "Three times a day", true],
  ])("on the demo, a paper with a medicine the group has and %s", async (_, directions, says) => {
    vi.stubEnv("APP_ENV", "demo");
    onTestFinished(() => void vi.unstubAllEnvs());
    await open();
    const words = ["CONTINUE taking these medications", "metformin 500 mg tablet", directions];
    const paper = madeUpPdf([words.map((text, line) => ({ x: 0, top: line * 24, text }))]);
    give(await found(() => document.querySelector<HTMLInputElement>("[data-quick-file-input]")), [
      new File([paper], "list.pdf", { type: "application/pdf" }),
    ]);
    await expect.poll(lines).toEqual(["paperwork"]);
    await openLine();
    const check = await found(review);
    expect(check.querySelectorAll("[data-scan-row]")).toHaveLength(1);
    expect(check.querySelector('[data-scan-row="ticked"]')).toBeNull();
    await userEvent.click(page.elementLocator(await found(() => check.querySelector("[data-scan-save]"))));
    await expect.element(page.getByText("Nothing is ticked to add", { exact: false })).toBeVisible();
    expect(check.textContent?.includes("Tick something")).toBe(says);
  });

  test("off with nothing ticked, there is nothing to save, and it says so", async () => {
    await open();
    await pickPlain();
    await expect.poll(lines).toEqual(["paperwork"]);
    await openLine();
    await userEvent.click(
      await found(() => document.querySelector<HTMLInputElement>("[data-keep-document]")),
    );
    expect((await found(review)).innerText).not.toMatch(/\bkept\b/i);
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector<HTMLButtonElement>("[data-scan-save]"))),
    );
    await expect.element(page.getByText("Nothing is ticked to add", { exact: false })).toBeVisible();
    expect(lines()).toEqual(["paperwork"]);
  });

  test("with the flag off a paper is read as the list it holds, and nothing offers Paperwork", async () => {
    setFlagOverride("paperwork", false);
    await open();
    await pickPdf();
    await expect.poll(lines).toEqual(["medicationList"]);
    await openLine();
    await userEvent.click(
      page.elementLocator(await found(review)).getByRole("button", { name: /^Read it another way/ }),
    );
    await found(() => document.querySelector("[role=menuitemradio]"));
    expect(
      [...document.querySelectorAll("[role=menuitemradio]")].map((one) => one.textContent.trim()),
    ).not.toContain("Paperwork");
  });
});

describe("a file is a document", () => {
  const typed = (...rows: string[]) =>
    new File([madeUpPdf([rows.map((text, at) => ({ x: 0, top: at * 24, text }))])], "file.pdf", {
      type: "application/pdf",
    });
  const pick = async (file: File) =>
    give(await found(() => document.querySelector<HTMLInputElement>("[data-quick-file-input]")), [file]);

  test("one under no known heading is Paperwork, and so is a bare list; a clear lab report is Lab results; files picked together are one paper, lab reports a line each, and one that is no PDF or photo is refused", async () => {
    setFlagOverride("labScan", true);
    await open();
    await pick(typed("Cedar Hill Clinic", "It was good to see you today.", "Rest and drink water."));
    await expect.poll(lines).toEqual(["paperwork"]);
    await pick(
      typed(
        "Lisinopril 10 mg tablet",
        "Take 1 tablet by mouth daily",
        "Aspirin 81 mg tablet",
        "Take 1 tablet by mouth daily",
      ),
    );
    await expect.poll(lines).toEqual(["paperwork", "paperwork"]);
    await pick(new File([madeUpLabPdf("L01TablePdf")], "report.pdf", { type: "application/pdf" }));
    await expect.poll(lines).toEqual(["labResults", "paperwork", "paperwork"]);

    // Files picked together are one paper, whatever they hold; lab reports, each clearly one, are a line each.
    const again = async () => {
      dropWaitingScans();
      await expect.poll(lines).toEqual([]);
      return found(() => document.querySelector<HTMLInputElement>("[data-quick-file-input]"));
    };
    const report = (name: string) =>
      new File([madeUpLabPdf("L01TablePdf")], name, { type: "application/pdf" });
    give(await again(), [
      new File([madeUpPaperPdf()], "one.pdf", { type: "application/pdf" }),
      report("two.pdf"),
    ]);
    await expect.poll(lines).toEqual(["paperwork"]);
    expect(under()).toContain("2 files");
    give(await again(), [report("one.pdf"), report("two.pdf")]);
    await expect.poll(lines).toEqual(["labResults", "labResults"]);

    // One that is neither a PDF nor a photo is refused on the website, whatever its name says.
    give(await again(), [new File(["Rest and drink water."], "visit.pdf", { type: "application/pdf" })]);
    await expect.poll(lines).toEqual(["refused"]);
  });

  test("on the website a photo is refused by name, alone or beside PDFs, which are one paper", async () => {
    const { papers } = await open();
    const photo = async (name: string) => new File([await drawnJpeg(320, 200)], name, { type: "image/jpeg" });
    const said = () => all().map((one) => (one.dataset.quickLine === "refused" ? one.textContent : null));
    const input = await found(() => document.querySelector<HTMLInputElement>("[data-quick-file-input]"));
    expect(input.accept).toBe("application/pdf");
    await pick(await photo("page.jpg"));
    await expect.poll(lines).toEqual(["refused"]);
    expect(said()[0]).toContain("page.jpg: ");
    give(input, [
      typed("Rest and drink water."),
      // By its bytes: a photo named as a PDF is one all the same.
      new File([await photo("other")], "other.pdf", { type: "application/pdf" }),
      typed("Call the clinic."),
    ]);
    await expect.poll(lines).toEqual(["refused", "paperwork", "refused"]);
    expect(said()[0]).toContain("other.pdf: ");
    expect(all()[1]?.textContent).toContain("2 files");
    expect(await papers()).toEqual([]);
  });

  test("files still being looked at when the session ends add no line, their owner's waiting files kept", async () => {
    await open();
    let look = () => {};
    const looked = new Promise<void>((done) => (look = done));
    const asked = vi.fn();
    // A phone slow to read the files' first bytes.
    const slow = (name: string) => {
      const file = new File([madeUpPaperPdf()], name, { type: "application/pdf" });
      const slice = file.slice.bind(file);
      file.slice = (...range) => {
        const part = slice(...range);
        const read = part.arrayBuffer.bind(part);
        part.arrayBuffer = async () => {
          asked();
          await looked;
          return read();
        };
        return part;
      };
      return file;
    };
    const input = await found(() => document.querySelector<HTMLInputElement>("[data-quick-file-input]"));
    const files = [slow("one.pdf"), slow("two.pdf")];
    Object.defineProperty(input, "files", { configurable: true, value: files });
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await expect.poll(() => asked.mock.calls.length).toBe(2);
    await forgetUserData({ keepPending: true });
    look();
    // A file picked after is read well past the slow ones' first bytes: its line is the only one.
    Reflect.deleteProperty(input, "files");
    await pickPlain();
    await expect.poll(lines).toEqual(["paperwork"]);
    expect(all()[0]?.textContent).not.toContain("2 files");
  });

  test("in an app that can't read a photo, it gets its check, which says so and saves it", async () => {
    vi.stubEnv("BUILD_TARGET", "native");
    onTestFinished(() => void vi.unstubAllEnvs());
    const { papers } = await open();
    await pick(new File([await drawnJpeg(320, 200)], "page.jpg", { type: "image/jpeg" }));
    await expect.poll(lines).toEqual(["paperwork"]);
    await openLine();
    expect(document.querySelector("[data-paper-status]")?.textContent).toContain(
      scan.text.paper.photosUnreadKept_one.replace("{{count}}", "1"),
    );
    await userEvent.fill(page.getByRole("textbox", { name: "Title" }), "Visit report");
    await save();
    expect(await papers()).toMatchObject([{ title: "Visit report" }]);
    expect(await filesHeld()).toBe(1);
  });

  test("on a phone a chosen photo with no words is a paper too, and what one says is stored with it", async () => {
    onPhone();
    const { papers } = await open();
    capture.still = { lines: [], barcodes: [], pages: 1, pagesRead: 1 };
    await drop("blank.jpg");
    await expect.poll(lines).toEqual(["paperwork"]);
    await openLine();
    expect(document.querySelector("[data-paper-status]")?.textContent).toContain("gave no words");
    await save();
    expect((await waiting(TEST_USER.id)).map((one) => !!one.text)).toEqual([false]);
    capture.still = {
      lines: [{ text: "Rest and drink water." }],
      barcodes: [],
      pages: 1,
      pagesRead: 1,
    };
    await drop("page.jpg");
    await expect.poll(lines).toEqual(["paperwork", "added"]);
    await openLine();
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector<HTMLButtonElement>("[data-scan-save]"))),
    );
    await expect.poll(lines).toEqual(["added", "added"]);
    expect((await waiting(TEST_USER.id)).map((one) => !!one.text)).toEqual([false, true]);
    expect(await papers()).toHaveLength(2);
  });
});

test("a chosen photo of a lab report is Lab results, its switch on at first, and is kept with its text", async () => {
  onPhone();
  setFlagOverride("labScan", true);
  const { device } = await open();
  const report = LAB_PAGES.find((one) => one.id === "L01TablePdf")!;
  capture.still = { lines: [...report.lines], barcodes: [], pages: 1, pagesRead: 1 };
  await drop("report.jpg");
  await expect.poll(lines).toEqual(["labResults"]);
  await openLine();
  const keep = await found(() => document.querySelector<HTMLInputElement>("[data-keep-document]"));
  expect(keep.checked).toBe(true);
  await save();
  const kept = await waiting(TEST_USER.id);
  expect(kept.map((one) => [one.mime, !!one.text])).toEqual([["image/jpeg", true]]);
  const [entry] = await device.query<{ id: string }>(
    "SELECT id FROM timeline_entry WHERE kind = 'labResults' AND deleted_at IS NULL ORDER BY created_at DESC",
  );
  expect(kept[0]?.target).toMatchObject({ entryId: entry?.id });
});

describe("the scanner's Paperwork, on a phone", () => {
  test("two photos chosen are one paper with both files, and its check opens by itself", async () => {
    onPhone();
    const { papers } = await open();
    await startScanner();
    // The how-to's Paperwork opens the same chooser, and closes with the scanner; Cancel goes back to the camera (B-4638).
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector("[data-scan-how-open]"))),
    );
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector("[data-scan-how-to-choose]"))),
    );
    const opened = await found(() => document.querySelector<HTMLElement>("[data-paper-choose]"));
    expect(document.querySelector("[data-scan-how-to]")).toBeNull();
    await userEvent.click(page.elementLocator(opened).getByRole("button", { name: "Cancel" }));
    await expect.poll(() => capture.running).toBe(true);
    const chooser = await openChooser();
    // No camera of ours runs while a paper's files are chosen.
    await expect.poll(() => capture.running).toBe(false);
    const paper = PAPERS.find((one) => one.id === "DischargeHeadings")!;
    capture.still = { lines: [...paper.lines], barcodes: [], pages: 1, pagesRead: 1 };
    const photo = async (name: string) => new File([await drawnJpeg(320, 200)], name, { type: "image/jpeg" });
    give(chooser.querySelector<HTMLInputElement>('[data-paper-input="photos"]')!, [
      await photo("page-1.jpg"),
      await photo("page-2.jpg"),
    ]);
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector("[data-paper-read]:enabled"))),
    );
    await found(() => review()?.querySelector("[data-scan-row]"));
    expect(document.querySelector<HTMLElement>("[data-paper-kept]")?.dataset.paperKept).toBe("2");
    await save();
    expect(await papers()).toHaveLength(1);
    expect(await filesHeld()).toBe(2);
  });
});

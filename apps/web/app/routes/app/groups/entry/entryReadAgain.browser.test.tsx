import type { DeviceRoute } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";
import type { EntryRow } from "~/lib/timeline/timeline.sync";
import type { SeededDocument } from "../profile/documentsWorld";

import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { clearFlagOverrides, setFlagOverride } from "~/lib/app-shell/flags";
import { forgetDeviceFiles, waiting } from "~/lib/documents/deviceFiles";
import { toTimelineEntries } from "~/lib/timeline/timeline.sync";
import { apiCalls } from "../../../../../test/api";
import { renderWithDevice } from "../../../../../test/device";
import { fx, newId, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { found } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { madeUpLabPdf } from "../../../../../test/madeUpLabPdf";
import { madeUpPaperPdf } from "../../../../../test/madeUpPaperPdf";
import { documentHandlers, documentRows, newDocumentStore, sealDocument } from "../profile/documentsWorld";
import * as fileRoute from "./files/view/route";
import * as entryRoute from "./route";

/** What the group has, held until let go: a lab report's check waits on it. */
const history = vi.hoisted(() => ({ hold: null as Promise<void> | null, answered: 0 }));
vi.mock("~/lib/timeline/labReports.sync", async (original) => {
  const real = await original<{ labsHere: (...args: unknown[]) => Promise<unknown> }>();
  const labsHere = async (...args: unknown[]) => {
    await history.hold;
    const here = await real.labsHere(...args);
    history.answered += 1;
    return here;
  };
  return { ...real, labsHere };
});

// A kept file read again on its own sheet: its text is replaced, and a paper's or a lab report's check opens on the
// stored entry, which nothing changes before its Save. No way to it for who may not change the entry, nor for a
// picture on the website, which reads none. Every name and paper is made up.

const G = "/app/groups/:groupId";
const ROUTES: DeviceRoute[] = [
  { path: `${G}/entries/:entryId`, module: entryRoute },
  { path: `${G}/entries/:entryId/files/:documentId`, module: fileRoute },
];
const PAPER = fx.paperwork({
  title: "From the hospital",
  summary: "Home on Monday.",
  occurredAt: "2026-12-22T18:30:00.000Z",
});
const LABS = fx.labResults({ title: "Blood work", occurredAt: "2026-12-22T18:30:00.000Z" });
const NOTE = fx.note({ title: "Visit", text: "Went well." });
const FILE = newId();

const open = async (entryId: string, file: Partial<SeededDocument>, role: GroupRole = "owner") => {
  const store = newDocumentStore();
  store.texts = new Map();
  store.documents.push(
    await sealDocument(store, {
      id: FILE,
      kind: "entry",
      entryId,
      name: "Discharge papers",
      mime: "application/pdf",
      ...file,
    }),
  );
  let push = async () => {};
  const device = await renderWithDevice({
    route: ROUTES,
    url: appUrls.entryFile(TEST_GROUP.id, entryId, FILE),
    role,
    connected: true,
    fixtures: [PAPER, LABS, NOTE, documentRows(store, role)],
    api: apiCalls().record(documentHandlers(store, role, () => push())),
  });
  push = () => device.sync(documentRows(store, role));
  await found(() => document.querySelector("[data-document-view]"));
  return { device, store };
};
const bytes = async (file: BlobPart) => new Uint8Array(await new Blob([file]).arrayBuffer());
const button = () => document.querySelector<HTMLButtonElement>("[data-read-file]");
const review = () => document.querySelector<HTMLElement>("[data-scan-review]");
const readIt = async () => userEvent.click(page.elementLocator(await found(button)));
/** The entry as its page reads it, whichever way its row spells a moment. */
const stored = async (device: Awaited<ReturnType<typeof open>>["device"], id: string) =>
  toTimelineEntries(await device.query<EntryRow>("SELECT * FROM timeline_entry WHERE id = ?", [id])).map(
    ({ title, details, occurredAt, allDay }) => ({
      title,
      details,
      at: new Date(occurredAt).toISOString(),
      allDay,
    }),
  );

beforeEach(async () => {
  await forgetDeviceFiles();
  setFlagOverride("paperwork", true);
  setFlagOverride("labScan", true);
});
afterEach(clearFlagOverrides);

describe("reading a kept file again", () => {
  test("stores the text and opens the paper's check on the paper; left, nothing saved has changed", async () => {
    const { device, store } = await open(PAPER.id, { bytes: await bytes(madeUpPaperPdf()) });
    const before = await stored(device, PAPER.id);
    await readIt();
    await found(review);
    expect(store.texts?.get(FILE)?.text).toContain("Ceftriaxone".toLowerCase());
    // What stands on the paper stands in its check, over what the file says of itself.
    await expect.element(getByCss("[name=paper-title]")).toHaveValue("From the hospital");
    // It is read again to suggest: the paper is kept as it is, and has no switch to leave it out.
    expect(document.querySelector("[data-keep-document]")).toBeNull();
    await userEvent.click(page.elementLocator(await found(review)).getByRole("button", { name: "Cancel" }));
    await expect.poll(review).toBeNull();
    expect(await stored(device, PAPER.id)).toEqual(before);
    expect(await device.query("SELECT id FROM medication")).toEqual([]);
  });

  test("saved, the finds go on the paper: its day, time and words stay, and its file isn't stored twice", async () => {
    const { device, store } = await open(PAPER.id, { bytes: await bytes(madeUpPaperPdf()) });
    const before = await stored(device, PAPER.id);
    await readIt();
    await userEvent.click(page.elementLocator(await found(() => document.querySelector("[data-scan-save]"))));
    await expect.poll(review).toBeNull();
    expect((await device.query("SELECT id FROM medication")).length).toBeGreaterThan(0);
    expect(await stored(device, PAPER.id)).toEqual(before);
    expect(store.documents).toHaveLength(1);
  });

  test("the paper deleted elsewhere meanwhile, Save makes a new one with the file", async () => {
    const { device } = await open(PAPER.id, { bytes: await bytes(madeUpPaperPdf()) });
    await readIt();
    await found(review);
    await device.db.powersync.execute(
      "UPDATE timeline_entry SET deleted_at = '2027-06-09T12:00:00.000000Z' WHERE id = ?",
      [PAPER.id],
    );
    await expect.poll(() => document.querySelector("[data-entry-medications]")).toBeNull();
    await userEvent.click(page.elementLocator(await found(() => document.querySelector("[data-scan-save]"))));
    await expect.poll(review).toBeNull();
    const papers = await device.query<{ id: string }>(
      "SELECT id FROM timeline_entry WHERE kind = 'paperwork' AND deleted_at IS NULL",
    );
    await expect
      .poll(() => [device.location()])
      .toEqual(papers.map(({ id }) => appUrls.entry(TEST_GROUP.id, id)));
    await expect
      .poll(async () => (await waiting(TEST_USER.id)).map((file) => file.target))
      .toEqual(papers.map(({ id }) => ({ entryId: id })));
  });

  test.each([
    ["a paper", PAPER.id, () => madeUpPaperPdf()],
    ["a lab report", LABS.id, () => madeUpLabPdf("L01TablePdf")],
  ])(
    "%s the server has no more room to search says so in its check, though this device doesn't know",
    async (_what, id, pdf) => {
      const { store } = await open(id, { bytes: await bytes(pdf()) });
      store.textFull = true;
      await readIt();
      await found(review);
      await found(() => document.querySelector("[data-search-full-line]"));
      expect(store.texts?.size).toBe(0);
    },
  );

  test("a lab report's results are checked on its own entry", async () => {
    await open(LABS.id, { bytes: await bytes(madeUpLabPdf("L01TablePdf")) });
    await readIt();
    expect((await found(review)).textContent).toMatch(/sodium/i);
  });

  test("a lab report's reading called off opens no check, however late its answer", async () => {
    let release = () => {};
    history.hold = new Promise((done) => (release = done));
    onTestFinished(() => void (history.hold = null));
    const { device } = await open(LABS.id, { bytes: await bytes(madeUpLabPdf("L01TablePdf")) });
    history.answered = 0;
    await readIt();
    const wait = () => document.querySelector<HTMLElement>("[data-lab-history-wait]");
    await found(wait);
    await userEvent.click(page.getByRole("button", { name: "Cancel" }));
    await expect.poll(wait).toBeNull();
    release();
    await expect.poll(() => history.answered).toBe(1);
    await device.settle();
    expect(review()).toBeNull();
  });

  test("any other entry's file gives its text alone", async () => {
    const { store } = await open(NOTE.id, { bytes: await bytes(madeUpPaperPdf()) });
    await readIt();
    await expect.poll(() => store.texts?.has(FILE)).toBe(true);
    // Done: it can be pressed again, and says so.
    await expect.poll(() => button()?.getAttribute("aria-busy") ?? "false").toBe("false");
    await expect.element(getByCss("[data-read-status]")).not.toBeEmptyDOMElement();
    expect(review()).toBeNull();
  });

  test("a file with no words says so, and no text is stored", async () => {
    const { store } = await open(PAPER.id, {});
    await readIt();
    await expect
      .poll(() => document.querySelector("[data-read-again] [role=alert]")?.textContent)
      .toBeTruthy();
    expect(review()).toBeNull();
    expect(store.texts?.size).toBe(0);
  });

  test("a store that is refused says why, and opens no check", async () => {
    const { store } = await open(PAPER.id, { bytes: await bytes(madeUpPaperPdf()) });
    // Removed on another device meanwhile: the server has it no more.
    store.documents[0]!.state = "pending";
    await readIt();
    await expect
      .poll(() => document.querySelector("[data-read-again] [role=alert]")?.textContent)
      .toBeTruthy();
    expect(review()).toBeNull();
  });

  test("isn't offered for a picture on the website", async () => {
    await open(PAPER.id, { mime: "image/jpeg" });
    await found(() => document.querySelector("[data-remove-document]"));
    expect(button()).toBeNull();
  });

  test("isn't offered to who may not change the entry", async () => {
    await open(PAPER.id, { bytes: await bytes(madeUpPaperPdf()) }, "viewer");
    await found(() => document.querySelector("[data-open-document]"));
    expect(button()).toBeNull();
  });
});

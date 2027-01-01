import type { DeviceRoute } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { ENGLISH, entrySections, labelWords, profilePages } from "@caretook/data/i18n";
import { entryKind } from "@caretook/data/labels/timeline";
import { beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { clearFlagOverrides, setFlagOverride } from "~/lib/app-shell/flags";
import { forgetDeviceFiles, waiting } from "~/lib/documents/deviceFiles";
import { apiCalls } from "../../../../../test/api";
import { renderWithDevice } from "../../../../../test/device";
import {
  at,
  entryMedication,
  fx,
  newId,
  recordTag,
  tag,
  TEST_GROUP,
  TEST_USER,
} from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { madeUpPaperPdf } from "../../../../../test/madeUpPaperPdf";
import * as medicationPage from "../medication/route";
import { documentHandlers, documentRows, drawnJpeg, newDocumentStore } from "../profile/documentsWorld";
import { QuickAddMenu } from "../timeline/QuickAddMenu";
import * as entryRoute from "./route";

// The app's SQLite: the browser's, which has the same class.
vi.mock("@powersync/capacitor", async () => ({
  PowerSyncDatabase: (await import("@powersync/web")).PowerSyncDatabase,
}));
vi.mock("capacitor-secure-storage-plugin", () => import("../../../../../test/emptyKeychain"));

// A paper's page and adding one by hand: a new paper saved by its file alone
// (a PDF, or several photos as one entry) or by its title with no file, a
// refused file, the same with no connection; its summary and its medication
// links by role; the papers on a medication's page; and the flag that hides
// every way to add one while an existing paper still opens. A new entry isn't
// on the stand-in server, so its files wait on the device, which is what the
// page shows. Every name and paper is made up.

const G = "/app/groups/:groupId";
const ROUTES: DeviceRoute[] = [
  { path: `${G}/entries/:entryId`, module: entryRoute },
  { path: `${G}/medications/:medicationId`, module: medicationPage },
];

const id = (n: number) => `5b7e2c10-3a4d-4f6e-9b18-7d2c4e6f8a${String(n).padStart(2, "0")}`;
const SOMEONE_ELSE = newId();
const SUMMARY = "Home on a new heart medicine. Call the clinic for a fever.";
const PAPER = fx.paperwork({
  id: id(1),
  title: "Discharge instructions",
  summary: SUMMARY,
  occurredAt: at(),
});
const BARE = fx.paperwork({ id: id(2), title: "Doctor's orders", occurredAt: at() });
const THEIRS = fx.paperwork({ id: id(3), title: "Clinic letter", summary: SUMMARY, createdBy: SOMEONE_ELSE });
const METOPROLOL = fx.medication({ id: id(10), name: "Metoprolol", strength: "25 mg" });
const CEFTRIAXONE = fx.medication({ id: id(11), name: "Ceftriaxone", strength: "1 g" });
const IN_HOSPITAL = tag("In hospital");

const world = () => [
  PAPER,
  BARE,
  THEIRS,
  METOPROLOL,
  CEFTRIAXONE,
  IN_HOSPITAL,
  recordTag(IN_HOSPITAL.id, CEFTRIAXONE.id, "medicationId"),
  entryMedication(PAPER.id, CEFTRIAXONE.id),
  entryMedication(THEIRS.id, CEFTRIAXONE.id),
];

const open = async (
  url: string,
  { role = "owner", connected = true }: { role?: GroupRole; connected?: boolean } = {},
) => {
  const store = newDocumentStore();
  store.entries = [{ id: PAPER.id, createdBy: TEST_USER.id }];
  const calls = apiCalls();
  let push = async () => {};
  const device = await renderWithDevice({
    route: ROUTES,
    url,
    role,
    connected,
    fixtures: [world(), documentRows(store, role)],
    api: calls.record(documentHandlers(store, role, () => push())),
  });
  push = () => device.sync(documentRows(store, role));
  return { ...device, calls };
};
type Opened = Awaited<ReturnType<typeof open>>;
const entryUrl = (entryId: string) => appUrls.entry(TEST_GROUP.id, entryId);
const NEW_PAPER = appUrls.newEntry(TEST_GROUP.id, "paperwork");

const papers = (device: Opened) =>
  device.query<{ id: string; title: string | null }>(
    "SELECT id, title FROM timeline_entry WHERE kind = 'paperwork' AND id NOT IN (?, ?, ?)",
    [PAPER.id, BARE.id, THEIRS.id],
  );
const waitingFiles = () => [
  ...document.querySelectorAll<HTMLElement>('[data-region="files"] [data-waiting-document]'),
];
/** Put `files` in one of the new paper's pickers, as choosing them does. */
const pick = async (how: "pdf" | "camera" | "photos", files: File[]) => {
  const field = await found(() => document.querySelector<HTMLInputElement>(`[data-paper-input="${how}"]`));
  const chosen = new DataTransfer();
  for (const file of files) chosen.items.add(file);
  field.files = chosen.files;
  field.dispatchEvent(new Event("change", { bubbles: true }));
};
const pdf = (name: string) =>
  new File([new TextEncoder().encode("%PDF-1.4\n%a made-up paper\n")], name, { type: "application/pdf" });
const photo = async (name: string) => new File([await drawnJpeg(640, 400)], name, { type: "image/jpeg" });

/** The app's build until the test ends, on a phone that can't scan. */
const inTheApp = () => {
  vi.stubEnv("BUILD_TARGET", "native");
  onTestFinished(() => void vi.unstubAllEnvs());
};

/** The paper's check, open over its page once its files are read. */
const inCheck = () => found(() => document.querySelector<HTMLElement>("[data-scan-review]"));
const saveCheck = async () => {
  await inCheck();
  await userEvent.click(getByCss("[data-scan-save]"));
};

const summaryOf = async (device: Opened, entryId: string) => {
  const [row] = await device.query<{ details: string | null }>(
    "SELECT details FROM timeline_entry WHERE id = ?",
    [entryId],
  );
  return row?.details ? (JSON.parse(row.details) as { summary?: string }).summary : null;
};
const linkedTo = async (device: Opened, entryId: string) =>
  (
    await device.query<{ medication_id: string }>(
      "SELECT medication_id FROM timeline_entry_medication WHERE entry_id = ? ORDER BY medication_id",
      [entryId],
    )
  ).map((r) => r.medication_id);
const medicationRows = () =>
  [...document.querySelectorAll<HTMLElement>("[data-entry-medications] [data-entry-medication]")].map(
    (el) => el.dataset.entryMedication,
  );
const CONTROLS = "[data-edit-summary], [data-entry-medications-link], [data-entry-medication-remove]";

// No file of an earlier test still waits to go up.
beforeEach(() => forgetDeviceFiles());

describe("adding a paper by hand", () => {
  test.each([
    ["connected", true],
    ["with no connection", false],
  ])("%s, a PDF chosen on a new paper saves the paper with its file on it", async (_, connected) => {
    const device = await open(NEW_PAPER, { connected });
    await pick("pdf", [pdf("discharge.pdf")]);
    // Nothing could be read of it: its check opens all the same, and says so.
    await inCheck();
    expect(document.querySelector("[data-paper-status]")?.textContent).toContain("gave no words");
    expect(await papers(device)).toEqual([]);
    await saveCheck();
    await waitUntil(() => waitingFiles().length === 1, "the paper's file");
    const saved = await papers(device);
    expect(saved).toHaveLength(1);
    expect(device.location()).toBe(entryUrl(saved[0]!.id));
    // The entry isn't on the server yet: nothing is sent for a file on it.
    expect(device.calls.of("documents.begin")).toEqual([]);
  });

  test("in the app, three photos chosen at once are one paper with three files", async () => {
    inTheApp();
    const device = await open(NEW_PAPER);
    await pick("photos", [await photo("page-1.jpg"), await photo("page-2.jpg"), await photo("page-3.jpg")]);
    await saveCheck();
    await waitUntil(() => waitingFiles().length === 3, "the paper's three files");
    expect(await papers(device)).toHaveLength(1);
  });

  test("a title alone saves a paper with no file", async () => {
    const device = await open(NEW_PAPER);
    await userEvent.fill(getByCss('[data-region="title"] textarea'), "Visit summary");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => papers(device)).toMatchObject([{ title: "Visit summary" }]);
    await device.settle();
    expect(waitingFiles()).toEqual([]);
  });

  test("on the website a file that is no PDF, whatever its name says, is refused as it is stored, and the paper stays", async () => {
    const device = await open(NEW_PAPER);
    await pick("pdf", [new File(["not a paper"], "notes.pdf", { type: "application/pdf" })]);
    await saveCheck();
    await found(() =>
      [...document.querySelectorAll("[role=alertdialog], [role=alert], [role=status]")].find((el) =>
        el.textContent?.includes(profilePages.text.documents.refused.websitePdfOnly),
      ),
    );
    expect(await papers(device)).toHaveLength(1);
    expect(waitingFiles()).toEqual([]);
    await userEvent.click(document.body);
  });
});

describe("a paper deleted elsewhere while its check is open", () => {
  const deleteElsewhere = (device: Opened) =>
    device.db.powersync.execute(
      "UPDATE timeline_entry SET deleted_at = '2027-06-09T12:00:00.000000Z' WHERE id = ?",
      [BARE.id],
    );
  const summaryField = () =>
    found(() => document.querySelector<HTMLTextAreaElement>('[name="paper-summary"]'));

  test("the check stays with what was typed, and Save makes a new paper with the file", async () => {
    const device = await open(entryUrl(BARE.id));
    await pick("pdf", [pdf("orders.pdf")]);
    await inCheck();
    await userEvent.fill(await summaryField(), "No driving for a week.");
    await deleteElsewhere(device);
    await waitUntil(() => !document.querySelector("[data-entry-medications]"), "the page without its paper");
    expect((await summaryField()).value).toBe("No driving for a week.");
    await saveCheck();
    await waitUntil(() => waitingFiles().length === 1, "the new paper's file");
    const made = (await papers(device)).map((one) => one.id);
    await expect.poll(() => [device.location()]).toEqual(made.map(entryUrl));
    expect(await summaryOf(device, made[0] ?? "")).toBe("No driving for a week.");
  });

  test("the check left, no file is kept on the deleted paper, and it is said", async () => {
    const device = await open(entryUrl(BARE.id));
    await pick("pdf", [pdf("orders.pdf")]);
    await inCheck();
    await deleteElsewhere(device);
    await waitUntil(() => !document.querySelector("[data-entry-medications]"), "the page without its paper");
    await userEvent.keyboard("{Escape}");
    await expect.element(page.getByText(entrySections.text.files.paperDeleted_one)).toBeInTheDocument();
    expect(await waiting(TEST_USER.id)).toEqual([]);
    expect(await papers(device)).toEqual([]);
  });
});

test("a day set by hand on a stored paper stands in its check, with its time", async () => {
  const device = await open(entryUrl(BARE.id));
  const day = "2027-06-01T15:30:00.000000Z";
  await device.db.powersync.execute("UPDATE timeline_entry SET occurred_at = ?, all_day = 0 WHERE id = ?", [
    day,
    BARE.id,
  ]);
  await device.settle();
  await pick("pdf", [new File([madeUpPaperPdf()], "orders.pdf", { type: "application/pdf" })]);
  await saveCheck();
  await waitUntil(() => waitingFiles().length === 1, "the paper's file");
  expect(
    await device.query("SELECT occurred_at, all_day FROM timeline_entry WHERE id = ?", [BARE.id]),
  ).toEqual([{ occurred_at: day, all_day: 0 }]);
});

describe("a paper's files on the website", () => {
  const onPage = (text: string) =>
    found(() =>
      [...document.querySelectorAll("[role=alertdialog], [role=alert], [role=status]")].find((el) =>
        el.textContent?.includes(text),
      ),
    );
  const refused = (name: string) => `${name}: ${profilePages.text.documents.refused.websitePdfOnly}`;

  test("a new paper takes no photo: one is refused by name, and the PDF chosen with it goes in", async () => {
    const device = await open(NEW_PAPER);
    await pick("pdf", [await photo("page.jpg")]);
    await onPage(refused("page.jpg"));
    expect(await papers(device)).toEqual([]);
    expect(document.querySelector('[data-paper-input="photos"], [data-paper-input="camera"]')).toBeNull();
    await pick("pdf", [await photo("other.jpg"), pdf("orders.pdf")]);
    await saveCheck();
    await waitUntil(() => waitingFiles().length === 1, "the PDF alone");
    expect(await papers(device)).toHaveLength(1);
  });

  /** Put `files` in the stored paper's band at once. */
  const give = async (files: File[]) => {
    const field = await found(() =>
      document.querySelector<HTMLInputElement>('[data-region="files"] [data-file-input]'),
    );
    const chosen = new DataTransfer();
    for (const file of files) chosen.items.add(file);
    field.files = chosen.files;
    field.dispatchEvent(new Event("change", { bubbles: true }));
    return field.accept;
  };
  const listed = () =>
    [...document.querySelectorAll('[data-region="files"] [data-document] [data-document-name]')].map(
      (el) => el.textContent,
    );
  // An Easy helper's: a paper with no file is a writer's to read first, and shows the way to do that instead.
  const stored = () => open(entryUrl(PAPER.id), { role: "easy_helper" });

  test("a stored paper's band refuses a photo and takes the PDF beside it, and its text has no photo to add", async () => {
    const device = await stored();
    // By its bytes: a photo named as a PDF is one all the same.
    const named = new File([await photo("page.jpg")], "page.pdf", { type: "application/pdf" });
    expect(await give([named, pdf("orders.pdf")])).toBe("application/pdf");
    await onPage(refused("page.pdf"));
    await expect.poll(listed).toEqual(["orders.pdf"]);
    expect(document.querySelector("[data-add-photo]")).toBeNull();
    // One pasted into the text is refused the same way.
    const paste = async (name: string, words?: string, html?: string) => {
      const clipboardData = new DataTransfer();
      clipboardData.items.add(await photo(name));
      if (words) clipboardData.setData("text/plain", words);
      if (html) clipboardData.setData("text/html", html);
      const text = await found(() => document.querySelector("[contenteditable=true]"));
      text.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
    };
    await paste("pasted.jpg");
    await onPage(refused("pasted.jpg"));
    // Beside words, it is refused and they go in; its name alone, which a computer adds to a copied file, doesn't.
    const written = () => document.querySelector("[contenteditable=true]")?.textContent;
    await paste("beside.jpg", "Bring both forms");
    await onPage(refused("beside.jpg"));
    expect(written()).toContain("Bring both forms");
    await paste("named.jpg", "named.jpg");
    await onPage(refused("named.jpg"));
    expect(written()).not.toContain("named.jpg");
    // The picture a word processor puts beside its words isn't named: they go in, and nothing is said.
    await paste("image.png", "From a letter", "<p>From a letter</p>");
    await expect.poll(written).toContain("From a letter");
    await expect.poll(() => document.querySelector("[data-note-notice]")).toBeNull();
    // A photo file of the same name, beside plain words, is refused by name.
    await paste("image.jpg", "Call the clinic");
    await onPage(refused("image.jpg"));
    expect(written()).toContain("Call the clinic");
    // Full screen it is said in the dialog, which a toast would lie under.
    await userEvent.click(getByCss("[data-note-full-screen-toggle]"));
    await paste("again.jpg");
    await expect
      .poll(() => document.querySelector("dialog[open] [data-note-notice]")?.textContent)
      .toBe(refused("again.jpg"));
    // Of this paper's files (an earlier test's may still be going up) only the PDF was sent.
    expect(device.calls.of("documents.begin")).toMatchObject([{ name: "orders.pdf" }]);
  });

  test("in the app a stored paper takes a photo, in its band and its text", async () => {
    inTheApp();
    const device = await stored();
    await found(() => document.querySelector("[data-add-photo]"));
    await give([await photo("page.jpg")]);
    await expect.poll(listed).toEqual(["page.jpg"]);
    expect(device.calls.of("documents.begin")).toMatchObject([{ name: "page.jpg", mime: "image/jpeg" }]);
  });
});

describe("a paper's summary and medications", () => {
  test("a writer changes the summary, and Undo puts the old one back", async () => {
    const device = await open(entryUrl(PAPER.id), { role: "caretaker" });
    await userEvent.click(getByCss("[data-edit-summary]"));
    await userEvent.fill(getByCss("[data-summary-form] textarea"), "Stopped lisinopril until the follow-up.");
    await userEvent.click(getByCss("[data-summary-form] button[type=submit]"));
    await expect.poll(() => summaryOf(device, PAPER.id)).toBe("Stopped lisinopril until the follow-up.");
    await userEvent.click(page.getByRole("button", { name: "Undo" }));
    await expect.poll(() => summaryOf(device, PAPER.id)).toBe(SUMMARY);
  });

  test("an Easy helper adds a summary to their own paper", async () => {
    const device = await open(entryUrl(BARE.id), { role: "easy_helper" });
    await userEvent.click(getByCss("[data-edit-summary]"));
    await userEvent.fill(getByCss("[data-summary-form] textarea"), "Take with food.");
    await userEvent.click(getByCss("[data-summary-form] button[type=submit]"));
    await expect.poll(() => summaryOf(device, BARE.id)).toBe("Take with food.");
  });

  test("an Easy helper sees another's paper, its summary and medications, with no controls", async () => {
    await open(entryUrl(THEIRS.id), { role: "easy_helper" });
    const shown = await found(() => document.querySelector("[data-entry-summary]"));
    expect(shown.textContent).toBe(SUMMARY);
    await waitUntil(() => medicationRows().length === 1, "the paper's medication");
    expect(document.querySelector(CONTROLS)).toBeNull();
  });

  test("a viewer sees the summary and the medications, tags and all, with no controls", async () => {
    await open(entryUrl(PAPER.id), { role: "viewer" });
    const shown = await found(() => document.querySelector("[data-entry-summary]"));
    expect(shown.textContent).toBe(SUMMARY);
    await waitUntil(() => medicationRows().length === 1, "the paper's medication");
    expect(medicationRows()).toEqual([CEFTRIAXONE.id]);
    await expect
      .poll(() => document.querySelector(`[data-entry-medication="${CEFTRIAXONE.id}"]`)?.textContent)
      .toContain("In hospital");
    expect(document.querySelector(CONTROLS)).toBeNull();
  });

  test("a writer links a second medication, removes the first and takes the removal back", async () => {
    const device = await open(entryUrl(PAPER.id), { role: "caretaker" });
    await waitUntil(() => medicationRows().length === 1, "the paper's medication");
    await userEvent.click(getByCss("[data-entry-medications-link]"));
    // Only what isn't linked yet is offered.
    await found(() => document.querySelector(`[role="option"][data-key="${METOPROLOL.id}"]`));
    expect(document.querySelector(`[role="option"][data-key="${CEFTRIAXONE.id}"]`)).toBeNull();
    await userEvent.click(getByCss(`[role="option"][data-key="${METOPROLOL.id}"]`));
    await expect.poll(() => linkedTo(device, PAPER.id)).toEqual([METOPROLOL.id, CEFTRIAXONE.id]);
    await userEvent.click(
      getByCss(`[data-entry-medication="${CEFTRIAXONE.id}"] [data-entry-medication-remove]`),
    );
    await expect.poll(() => linkedTo(device, PAPER.id)).toEqual([METOPROLOL.id]);
    await userEvent.click(page.getByRole("button", { name: "Undo" }));
    await expect.poll(() => linkedTo(device, PAPER.id)).toEqual([METOPROLOL.id, CEFTRIAXONE.id]);
  });

  test("a medication's page lists the papers that name it", async () => {
    await open(appUrls.medication(TEST_GROUP.id, CEFTRIAXONE.id));
    await waitUntil(
      () => document.querySelectorAll("[data-medication-papers] [data-medication-paper]").length === 2,
      "the medication's papers",
    );
  });

  test("a medication no paper names has no Paperwork list", async () => {
    const device = await open(appUrls.medication(TEST_GROUP.id, METOPROLOL.id));
    await found(() => document.querySelector("[data-medication-history]"));
    await device.settle();
    expect(document.querySelector("[data-medication-papers]")).toBeNull();
  });
});

describe("the paperwork flag", () => {
  const paperworkItem = () =>
    [...document.querySelectorAll<HTMLElement>("[role=menuitem]")].find(
      (item) => item.textContent.trim() === labelWords({ entryKind }, "paperwork", ENGLISH),
    ) ?? null;
  const openAddMenu = async () => {
    await renderWithDevice({
      element: <QuickAddMenu groupId={TEST_GROUP.id} dayKey="2026-12-01" label="Tuesday, Dec 1" />,
    });
    await userEvent.click(await found(() => document.querySelector<HTMLElement>("button[aria-haspopup]")));
    await found(() => document.querySelector("[role=menu]"));
  };

  test("on, the add menu offers Paperwork", async () => {
    await openAddMenu();
    expect(paperworkItem()).not.toBeNull();
  });

  const off = () => {
    setFlagOverride("paperwork", false);
    onTestFinished(clearFlagOverrides);
  };

  test("off, the add menu has no Paperwork", async () => {
    off();
    await openAddMenu();
    expect(paperworkItem()).toBeNull();
    await userEvent.keyboard("{Escape}");
  });

  test("off, a new paper is not found", async () => {
    off();
    const device = await open(NEW_PAPER);
    await expect.element(device.screen.getByRole("heading", { name: "Not found" })).toBeVisible();
  });

  test("off, a paper that exists still opens", async () => {
    off();
    await open(entryUrl(PAPER.id));
    expect((await found(() => document.querySelector("[data-entry-summary]"))).textContent).toBe(SUMMARY);
  });
});

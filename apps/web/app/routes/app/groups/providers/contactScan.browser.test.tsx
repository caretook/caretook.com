import { beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { closeQuickEntry, offerQuickEntry, quickEntryIsOpen } from "~/lib/assistant/quickEntryOpen";
import { dropWaitingScans, keepScan, scansNow, startScan } from "~/lib/scan/waitingScans";
import { renderWithDevice } from "../../../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import { capture, onPhone } from "../../../../../test/standInCapture";
import * as setupLayout from "../setup/layout/route";
import * as setupContacts from "../setup/providers/route";
import { ADD_PROVIDER, directory, fill, FORM, PROVIDER_ROUTES, PROVIDERS_URL, SHEET } from "./providerWorld";

vi.mock("@capacitor/core", () => import("../../../../../test/standInCapture"));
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

// Scan on Add contact: a made-up care team page, from a photo, is checked row by
// row, saved together with the place two of its people share, and taken back by
// one Undo. What each page says is the rules' own test's
// (packages/data/src/domain/scan/contactsTarget.test.ts).

/** One who is here already, one at a place that is here, two at a place that isn't. */
const PAGE = [
  "Elena Alvarez, MD",
  "Cardiology",
  "555-555-0101",
  "",
  "Dev Okafor, NP",
  "Cardiology",
  "Mercy General Hospital",
  "555-555-0142",
  "",
  "Ines Sample, DO",
  "Neurology",
  "Cedar Example Clinic",
  "555-555-0102",
  "",
  "Robin Placeholder, PA-C",
  "Cedar Example Clinic",
  "555-555-0103",
].map((text) => ({ text }));

const scanButton = () => page.getByRole("button", { name: "Scan", exact: true });
const pickPhoto = async (lines = PAGE) => {
  capture.still = { lines, barcodes: [], pages: 1, pagesRead: 1 };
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
/** The check's sections, each with its count, in their order. */
const sections = () =>
  [...document.querySelectorAll<HTMLElement>("[data-scan-to]")].map((one) => [
    one.dataset.scanTo,
    parseInt(one.textContent),
  ]);
const reviewRows = () =>
  [...document.querySelectorAll("[data-scan-review] [data-scan-row]")].map((row) => [
    row.getAttribute("data-scan-row"),
    ...[...row.querySelectorAll("[data-scan-badge]")].map((badge) => badge.getAttribute("data-scan-badge")),
  ]);
const ADDED = ["Cedar Example Clinic", "Dev Okafor, NP", "Ines Sample, DO", "Robin Placeholder, PA-C"];
type Device = Awaited<ReturnType<typeof renderWithDevice>>;
const added = (device: Device) =>
  device
    .query<{ name: string }>(
      `SELECT name FROM provider WHERE deleted_at IS NULL AND name IN (${ADDED.map(() => "?").join(", ")}) ORDER BY name`,
      ADDED,
    )
    .then((rows) => rows.map((row) => row.name));
/** Who works where, among what the scan added. */
const worksAt = (device: Device) =>
  device
    .query<{ who: string; place: string }>(
      `SELECT p.name AS who, w.name AS place FROM provider_place l
       JOIN provider p ON p.id = l.provider_id JOIN provider w ON w.id = l.place_id
       WHERE p.name IN (${ADDED.map(() => "?").join(", ")}) ORDER BY p.name`,
      ADDED,
    )
    .then((rows) => rows.map((row) => `${row.who} at ${row.place}`));

const openAdd = async () => {
  onPhone();
  const device = await renderWithDevice({
    route: PROVIDER_ROUTES,
    url: PROVIDERS_URL,
    fixtures: directory(),
  });
  await userEvent.click(await found(ADD_PROVIDER));
  await waitUntil(() => !!FORM(), "the add sheet");
  return device;
};

beforeEach(() => capture.reset());

// The user, 2026-12-24: "realistically done, scan another should work no matter where it is opened from".
describe("one scan after another, where the frame offers Jot", () => {
  const inScan = (name: string) =>
    page
      .elementLocator(document.querySelector("[data-scan-screen]")!)
      .getByRole("button", { name, exact: true });
  const waiting = () =>
    scansNow()
      .filter((one) => one.found)
      .map((one) => one.as);
  const offered = () => {
    onTestFinished(offerQuickEntry(true));
    onTestFinished(dropWaitingScans);
    onTestFinished(closeQuickEntry);
  };

  test("one page and Done is its check, as before, and nothing waits in Jot", async () => {
    offered();
    await openAdd();
    await userEvent.click(scanButton());
    await pickPhoto();
    // The scanner stops on what it read, and says it.
    const taken = await found(() => document.querySelector("[data-scan-taken]"));
    expect(taken.textContent).toContain("Contacts");
    await userEvent.click(inScan("Done"));
    await expect.poll(reviewRows).toEqual([["ticked"], ["ticked"], ["ticked"], ["unticked", "here"]]);
    expect(waiting()).toEqual([]);
    expect(quickEntryIsOpen()).toBe(false);
  });

  test("two pages wait in Jot, which opens over the form; the scanner closes with no check of its own", async () => {
    offered();
    await openAdd();
    await userEvent.click(scanButton());
    await pickPhoto();
    await found(() => document.querySelector("[data-scan-taken]"));
    await userEvent.click(inScan("Done, scan another"));
    // Between scans the box lists what was scanned, and a photo can be taken again.
    await expect.poll(() => document.querySelectorAll("[data-scan-kept]").length).toBe(1);
    // A door for pages alone says nothing of bottles.
    expect(document.querySelector("[data-scan-kept-list]")?.textContent).not.toContain("bottle");
    await pickPhoto();
    await found(() => document.querySelector("[data-scan-taken]"));
    await userEvent.click(inScan("Done"));
    await waitUntil(() => !document.querySelector("[data-scan-screen]"), "the scan to close");
    expect(reviewRows()).toEqual([]);
    expect(waiting()).toEqual(["contacts", "contacts"]);
    expect(quickEntryIsOpen()).toBe(true);
    // The form is where it was, under Jot.
    expect(FORM()).not.toBeNull();
  });

  const saidHere = () => document.querySelector("[data-scan-said]")?.textContent;

  test("with no picture, the words a band would say stand over what was read and what was kept", async () => {
    offered();
    await openAdd();
    await userEvent.click(scanButton());
    expect(saidHere()).toBeUndefined();
    await pickPhoto();
    await found(() => document.querySelector("[data-scan-taken]"));
    expect(saidHere()).toBe("Read. Tap Done to check it.");
    await userEvent.click(inScan("Done, scan another"));
    await expect.poll(saidHere).toBe("Contacts kept. Show the next one.");
  });

  test("a kept row opens its check, and the scanner is back when that is left", async () => {
    offered();
    await openAdd();
    await userEvent.click(scanButton());
    await pickPhoto();
    await found(() => document.querySelector("[data-scan-taken]"));
    await userEvent.click(inScan("Done, scan another"));
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector<HTMLElement>("[data-scan-kept]"))),
    );
    // Its check is Jot's own, over the form; the scanner makes room for it.
    await expect.poll(() => reviewRows().length).toBe(4);
    expect(document.querySelector("[data-scan-screen]")).toBeNull();
    await userEvent.click(
      page
        .elementLocator(await found(() => document.querySelector<HTMLElement>("[data-scan-review]")))
        .getByRole("button", { name: "Cancel", exact: true }),
    );
    await found(() => document.querySelector("[data-scan-screen]"));
    expect(quickEntryIsOpen()).toBe(false);
    // What it kept still waits, and is listed.
    expect(waiting()).toEqual(["contacts"]);
    await expect.poll(() => document.querySelectorAll("[data-scan-kept]").length).toBe(1);
  });

  test("the box lists all that waits in Jot; Done with nothing scanned here just closes the scanner", async () => {
    offered();
    const id = startScan(TEST_GROUP.id, TEST_USER.id);
    keepScan(id, { text: "Blood pressure was fine today", readings: [] });
    await openAdd();
    await userEvent.click(scanButton());
    await expect.poll(() => document.querySelectorAll("[data-scan-kept]").length).toBe(1);
    // Nothing was kept in this sitting: nothing says so.
    expect(saidHere()).toBeUndefined();
    await userEvent.click(inScan("Done"));
    await waitUntil(() => !document.querySelector("[data-scan-screen]"), "the scan to close");
    expect(quickEntryIsOpen()).toBe(false);
    expect(FORM()).not.toBeNull();
    expect(scansNow().length).toBe(1);
  });
});

describe("Scan on Add contact", () => {
  test("a page's contacts are checked, saved with the place they share, and taken back by one Undo", async () => {
    const device = await openAdd();
    await userEvent.click(scanButton());
    // A page is read from a still: no camera starts.
    expect(capture.starts).toBe(0);
    await pickPhoto();
    await expect.poll(reviewRows).toEqual([["ticked"], ["ticked"], ["ticked"], ["unticked", "here"]]);
    // Those read clearly first; the one the group has, closed at the end.
    expect(sections()).toEqual([
      ["ticked", 3],
      ["others", 1],
    ]);
    expect(await added(device)).toEqual([]);

    await userEvent.click(page.getByRole("button", { name: /^Add 3 / }));
    await expect.poll(() => added(device)).toEqual(ADDED);
    expect(await worksAt(device)).toEqual([
      "Dev Okafor, NP at Mercy General Hospital",
      "Ines Sample, DO at Cedar Example Clinic",
      "Robin Placeholder, PA-C at Cedar Example Clinic",
    ]);
    // Nothing of the person's was in the form, so the sheet has gone to the list.
    await expect.poll(() => !SHEET() && device.location()).toBe(PROVIDERS_URL);

    const toast = await found(() => document.querySelector<HTMLElement>("[data-contacts-scanned]"));
    expect(toast.textContent).toContain("3 contacts added");
    await userEvent.click(page.elementLocator(toast).getByRole("button", { name: "Undo" }));
    await expect.poll(() => added(device)).toEqual([]);
    // The hospital was here before the scan.
    expect(
      await device.query(
        "SELECT id FROM provider WHERE name = 'Mercy General Hospital' AND deleted_at IS NULL",
        [],
      ),
    ).toHaveLength(1);
  });

  test("a business card comes ticked and is saved with both its phones, labelled, and its email", async () => {
    const device = await openAdd();
    await userEvent.click(scanButton());
    await pickPhoto(
      [
        "Maple Heart Associates",
        "Dev Okafor, NP",
        "Cardiology",
        "12 Placeholder Rd, Suite 300",
        "Faketown, EX 00001",
        "Office (555) 555-0142",
        "Cell (555) 555-0143",
        "Fax (555) 555-0197",
        "dev@maple.example",
        "Caring for every beat",
      ].map((text) => ({ text })),
    );
    await expect.poll(reviewRows).toEqual([["ticked"]]);
    const shown = (key: string) =>
      document.querySelector(`[data-scan-review] [data-scan-value="${key}"]`)?.textContent;
    expect(shown("phone")).toMatch(/Office.*\(555\) 555-0142/);
    expect(shown("phone2")).toMatch(/Mobile.*\(555\) 555-0143/);
    expect(shown("email")).toContain("dev@maple.example");
    await userEvent.click(page.getByRole("button", { name: /^Edit Second phone/ }));
    const review = page.elementLocator(document.querySelector<HTMLElement>("[data-scan-review]")!);
    await expect.element(review.getByRole("textbox", { name: /^Second phone/ })).toBeVisible();
    await expect.element(review.getByRole("textbox", { name: "Email" })).toBeVisible();

    await userEvent.click(page.getByRole("button", { name: /^Add 1 / }));
    await expect
      .poll(() => device.query("SELECT phones, email FROM provider WHERE name = 'Dev Okafor, NP'", []))
      .toEqual([
        {
          phones: JSON.stringify([
            { label: "Office", number: "(555) 555-0142" },
            { label: "Mobile", number: "(555) 555-0143" },
          ]),
          email: "dev@maple.example",
        },
      ]);
    expect(await worksAt(device)).toEqual(["Dev Okafor, NP at Maple Heart Associates"]);
  });

  test("a row fixed in place is saved as fixed, and a form with something typed stays open", async () => {
    const device = await openAdd();
    await fill("name", "Someone typed");
    await userEvent.click(scanButton());
    await pickPhoto();
    await userEvent.click(
      // One tap on the value itself.
      await found(() => page.getByRole("button", { name: /^Edit Phone, .*0142/ }).query()),
    );
    const review = page.elementLocator(document.querySelector<HTMLElement>("[data-scan-review]")!);
    await review.getByRole("textbox", { name: "Phone" }).fill("555-555-0199");
    await userEvent.tab();
    await userEvent.click(page.getByRole("checkbox", { name: /^Add Ines Sample/ }));
    await userEvent.click(page.getByRole("checkbox", { name: /^Add Robin Placeholder/ }));
    await userEvent.click(page.getByRole("button", { name: /^Add 1 / }));
    await expect
      .poll(() => device.query("SELECT phones FROM provider WHERE name = 'Dev Okafor, NP'", []))
      .toEqual([{ phones: JSON.stringify([{ label: "", number: "555-555-0199" }]) }]);
    await waitUntil(() => !document.querySelector("[data-scan-review]"), "the review closed");
    expect(FORM()?.querySelector<HTMLInputElement>('[name="name"]')?.value).toBe("Someone typed");
  });

  test("two emails ask which, over both lines, and the one tapped is saved", async () => {
    const device = await openAdd();
    await userEvent.click(scanButton());
    await pickPhoto(
      [
        "Ines Sample, DO",
        "Neurology",
        "555-555-0102",
        "ines@cedar.example.com",
        "front.desk@cedar.example.com",
        "",
        "Robin Placeholder, PA-C",
        "Cardiology",
        "555-555-0103",
      ].map((text) => ({ text })),
    );
    const ask = await found(() =>
      document.querySelector<HTMLElement>('[data-scan-part="check"] [data-scan-ask$="-email"]'),
    );
    // The one read clearly stands first, though the page has it last.
    expect(sections()).toEqual([
      ["ticked", 1],
      ["to-check", 1],
    ]);
    const sure = await found(() => document.querySelector("[data-scan-row]"));
    expect(sure.textContent).toContain("Robin Placeholder");
    expect(sure.compareDocumentPosition(ask) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const line = ask.querySelector("[data-scan-strip]")?.textContent;
    expect(line).toContain("ines@cedar.example.com");
    expect(line).toContain("front.desk@cedar.example.com");
    const answer = (value: string) =>
      page.elementLocator(ask.querySelector<HTMLElement>(`[data-scan-answer="${value}"]`)!);
    await expect.element(answer("ines@cedar.example.com")).toBeVisible();
    await userEvent.click(answer("front.desk@cedar.example.com"));
    await expect.poll(() => reviewRows().map(([tick]) => tick)).toEqual(["ticked", "ticked"]);
    await userEvent.click(page.getByRole("button", { name: /^Add 2 / }));
    await expect
      .poll(() => device.query("SELECT email FROM provider WHERE name = 'Ines Sample, DO'", []))
      .toEqual([{ email: "front.desk@cedar.example.com" }]);
  });

  test("the photo's piece is over its question, and is gone once the check is left", async () => {
    const [made, freed] = [new Set<string>(), new Set<string>()];
    const [make, free] = [URL.createObjectURL.bind(URL), URL.revokeObjectURL.bind(URL)];
    vi.spyOn(URL, "createObjectURL").mockImplementation((from) => {
      const url = make(from);
      made.add(url);
      return url;
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation((url) => {
      freed.add(url);
      free(url);
    });
    onTestFinished(() => void vi.restoreAllMocks());
    await openAdd();
    await userEvent.click(scanButton());
    const card = ["Ines Sample, DO", "ines@cedar.example.com", "front.desk@cedar.example.com"];
    await pickPhoto(card.map((text, i) => ({ text, box: { x: 2, y: 2 + i * 12, width: 36, height: 8 } })));
    const image = await found(() =>
      document.querySelector<HTMLImageElement>('[data-scan-ask$="-email"] [data-scan-strip] img'),
    );
    expect(made).toContain(image.src);
    await userEvent.click(
      page
        .elementLocator(await found(() => document.querySelector<HTMLElement>("[data-scan-review]")))
        .getByRole("button", { name: "Cancel", exact: true }),
    );
    await waitUntil(() => !document.querySelector("[data-scan-review]"), "the check to close");
    // Every picture drawn is let go, nothing waits in Jot, and Scan starts afresh.
    await expect.poll(() => [...made].filter((url) => !freed.has(url))).toEqual([]);
    expect(scansNow()).toEqual([]);
    await userEvent.click(scanButton());
    await found(() => document.querySelector("[data-scan-screen]"));
    expect(document.querySelector("[data-scan-strip]")).toBeNull();
  });

  test("isn't there when editing", async () => {
    onPhone();
    const DEE = fx.provider({ name: "Dee Marsh", type: "person" });
    await renderWithDevice({
      route: PROVIDER_ROUTES,
      url: `${PROVIDERS_URL}/${DEE.id}/edit`,
      fixtures: [directory(), DEE],
    });
    await waitUntil(() => !!FORM(), "the edit sheet");
    expect(scanButton().query()).toBeNull();
  });

  test("isn't on a phone too old for it", async () => {
    capture.can = false;
    await openAdd();
    expect(scanButton().query()).toBeNull();
  });
});

test("a scanned page is added above setup's contact form", async () => {
  onPhone();
  capture.reset();
  await renderWithDevice({
    route: [
      {
        path: "/app/groups/:groupId/setup",
        module: setupLayout,
        children: [{ path: "/app/groups/:groupId/setup/contacts", module: setupContacts }],
      },
    ],
    url: `/app/groups/${TEST_GROUP.id}/setup/contacts`,
    role: "owner",
  });
  const listed = () =>
    [...document.querySelectorAll("[data-setup-added] li")].map((one) => one.textContent ?? "").join(" | ");
  // On the step the button names what to scan, over a rule; the phone scans, so nothing offers the app.
  await userEvent.click(
    await found(() => page.getByRole("button", { name: "Scan a care team list", exact: true }).query()),
  );
  expect(document.querySelector("[data-or-type]")).not.toBeNull();
  expect(document.querySelector("[data-get-app]")).toBeNull();
  await pickPhoto();
  // A new group has none of them: all four are ticked.
  await userEvent.click(await found(() => page.getByRole("button", { name: /^Add 4 / }).query()));
  await expect.poll(listed).toContain("Cedar Example Clinic");
  for (const name of ["Elena Alvarez, MD", "Dev Okafor, NP", "Mercy General Hospital"])
    expect(listed()).toContain(name);
});

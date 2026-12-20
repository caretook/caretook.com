import { GROUP_STORAGE_LIMIT, MAX_FILE_BYTES, MAX_FILE_SIZE_TEXT } from "@caretook/data/domain";
import { ERRORS } from "@caretook/data/errors";
import { profilePages } from "@caretook/data/i18n";
import { describe, expect, test, vi, afterEach, beforeEach } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { refusal } from "../../../../../test/api";
import { TEST_GROUP } from "../../../../../test/fixtures";
import { found } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { drawnJpeg, documentHandlers, newDocumentStore, sealDocument, tinyPdf } from "./documentsWorld";
import { openProfile, PROFILE_URL, rowsFor, SAM } from "./profileWorld";
import { forgetDeviceFiles } from "~/lib/documents/deviceFiles";

describe("document add", () => {
  // Adding a document: a writer picks a file and says what it is; the device
  // prepares and encrypts it, and only ciphertext reaches the store. Files over
  // the cap, types we don't take and a full group are refused with nothing
  // stored. Adding offline: documentWaiting.

  const NEW_URL = appUrls.newDocument(TEST_GROUP.id);
  const { kinds, refused, sheet } = profilePages.text.documents;

  const kind = (name: string) => page.getByRole("radio", { name });
  const nameField = () => page.getByRole("textbox", { name: profilePages.text.documents.sheet.name });
  const save = () => page.getByRole("button", { name: "Save" });
  const sheetError = () => getByCss("[role=dialog] [role=alert]");

  /** Put `file` in the sheet's picker, as choosing it does. */
  const pick = async (file: File) => {
    const input = await found(() =>
      document.querySelector<HTMLInputElement>("[data-document-form] input[type=file]"),
    );
    const chosen = new DataTransfer();
    chosen.items.add(file);
    input.files = chosen.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  };

  const isJpeg = (bytes: Uint8Array) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

  /** Fill the sheet with `file` as an insurance card and save it. */
  const addInsuranceCard = async (file: File) => {
    await pick(file);
    await userEvent.click(kind(kinds.insurance));
    await userEvent.click(save());
  };

  describe("adding a document", () => {
    test("a writer adds a photo as an insurance card: it shows with its preview, and the store holds only ciphertext", async () => {
      const device = await openProfile({ url: NEW_URL });
      await pick(new File([await drawnJpeg(640, 400)], "card.jpg", { type: "image/jpeg" }));

      // The name follows the kind until it's typed over; then it stays.
      await userEvent.click(kind(kinds.id));
      await expect.element(nameField()).toHaveValue(kinds.id);
      await userEvent.click(kind(kinds.insurance));
      await expect.element(nameField()).toHaveValue(kinds.insurance);
      await userEvent.clear(nameField());
      await userEvent.type(nameField(), "Example Mutual card");
      await userEvent.click(kind(kinds.other));
      await userEvent.click(kind(kinds.insurance));
      await expect.element(nameField()).toHaveValue("Example Mutual card");
      await userEvent.click(save());

      const row = getByCss("[data-section=documents] [data-document-kind=insurance]");
      await expect
        .element(getByCss("[data-document-name]", { within: row }))
        .toHaveTextContent("Example Mutual card");
      await expect.element(getByCss("[data-document-preview]", { within: row })).toBeVisible();
      const img = row.element().querySelector("img");
      await expect.poll(() => img?.complete && img.naturalWidth > 0).toBe(true);
      await expect.poll(() => document.querySelector("[data-document-form]")).toBeNull();
      // It arrived, so no toast says it's still on its way (once the screen settles, one queued at the close shows).
      await device.settle();
      expect(document.body.textContent).not.toContain(sheet.notYetHere);

      const [stored] = device.server.documents.documents;
      expect(stored).toMatchObject({ kind: "insurance", state: "ready", mime: "image/jpeg" });
      expect(device.server.documents.objects.size).toBe(2);
      for (const bytes of device.server.documents.objects.values()) expect(isJpeg(bytes)).toBe(false);
    });

    test("an add confirmed on the server that hasn't reached the device in time closes the sheet and says it's on its way", async () => {
      // The server takes it, but the ready row never syncs down.
      const device = await openProfile({ url: NEW_URL, api: { "documents.confirm": () => null } });
      // Only `Date` is faked: the wait for the row runs out as the test moves the clock.
      vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
      await addInsuranceCard(new File([await drawnJpeg()], "card.jpg", { type: "image/jpeg" }));
      await expect
        .poll(() => {
          vi.advanceTimersByTime(1_000);
          return document.querySelector("[data-document-form]");
        })
        .toBeNull();
      await expect.element(page.getByText(sheet.notYetHere)).toBeVisible();
      expect(device.calls.of("documents.confirm")).toHaveLength(1);
      expect(document.querySelector("[data-section=documents] [data-document-kind=insurance]")).toBeNull();
    });

    test("a file over the cap and an SVG are refused on the device, with nothing sent; a store refusing the upload says the upload failed, and logs its status", async () => {
      const device = await openProfile({ url: NEW_URL });
      const big = new Uint8Array(MAX_FILE_BYTES + 1);
      big.set(new TextEncoder().encode("%PDF-1.4\n"));
      await addInsuranceCard(new File([big], "scan.pdf", { type: "application/pdf" }));
      await expect
        .element(sheetError())
        .toHaveTextContent(refused.tooLarge.replace("{{maxFileSize}}", MAX_FILE_SIZE_TEXT));

      const svg =
        '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4"/></svg>';
      await pick(new File([svg], "card.svg", { type: "image/svg+xml" }));
      await userEvent.click(save());
      await expect.element(sheetError()).toHaveTextContent(refused.notAllowedType);

      expect(device.calls.of("documents.begin")).toEqual([]);
      expect(device.server.documents.objects.size).toBe(0);

      // A store refusing the upload says the upload failed, and logs its status.
      const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
      device.server.documents.refusePuts = 403;
      await addInsuranceCard(new File([await drawnJpeg()], "card.jpg", { type: "image/jpeg" }));
      await expect.element(sheetError()).toHaveTextContent(refused.uploadFailed);
      const [begun] = device.server.documents.documents;
      expect(error).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`${begun?.id}.*\\b403\\b`)));
      expect(device.calls.of("documents.confirm")).toEqual([]);
    });

    test("a group past its limit is refused with the service's words, and nothing is stored", async () => {
      const device = await openProfile({ url: NEW_URL, documents: [{ kind: "other", name: "Old scan" }] });
      const [old] = device.server.documents.documents;
      if (!old) throw new Error("No seeded document");
      old.fileBytes = GROUP_STORAGE_LIMIT;
      await addInsuranceCard(new File([await drawnJpeg()], "card.jpg", { type: "image/jpeg" }));
      await expect.element(sheetError()).toHaveTextContent(ERRORS["documentService:groupFull"].message);
      expect(device.server.documents.documents).toHaveLength(1);
      expect(device.server.documents.objects.size).toBe(2);
    });

    test("with no file store set up, it says so", async () => {
      await openProfile({
        url: NEW_URL,
        api: { "documents.begin": () => refusal("documentService:storageUnavailable") },
      });
      await addInsuranceCard(new File([await drawnJpeg()], "card.jpg", { type: "image/jpeg" }));
      await expect
        .element(sheetError())
        .toHaveTextContent(ERRORS["documentService:storageUnavailable"].message);
    });
  });
});

describe("document audience add", () => {
  // Picking who can see a profile document when adding it: the levels the
  // member may give for the kind, preselected from the group's starting level.

  const NEW_URL = appUrls.newDocument(TEST_GROUP.id);
  const { kinds, audience } = profilePages.text.documents;

  const kind = (name: string) => page.getByRole("radio", { name });
  const level = (name: string) => page.getByRole("radio", { name });
  const levels = () => ({
    everyone: level(audience.everyone),
    writers: level(audience.writers),
    admins: level(audience.admins),
  });

  const pick = async () => {
    const input = await found(() =>
      document.querySelector<HTMLInputElement>("[data-document-form] input[type=file]"),
    );
    const chosen = new DataTransfer();
    chosen.items.add(new File([await drawnJpeg()], "card.jpg", { type: "image/jpeg" }));
    input.files = chosen.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  };

  describe("the audience on the add sheet", () => {
    test("it preselects Writers and above, and an admin's pick of Admins and above goes to the server", async () => {
      const device = await openProfile({ url: NEW_URL, role: "admin" });
      await pick();
      await userEvent.click(kind(kinds.other));
      await expect.element(levels().writers).toBeChecked();
      await userEvent.click(levels().admins);
      await userEvent.click(page.getByRole("button", { name: "Save" }));
      await expect.poll(() => device.calls.of("documents.begin")).toHaveLength(1);
      expect(device.calls.of("documents.begin")[0]).toMatchObject({ audience: "admins" });
      expect(device.server.documents.documents[0]).toMatchObject({ audience: "admins" });
    });

    test("a caretaker isn't offered Admins and above, and at an Admins default gets Writers preselected", async () => {
      await openProfile({ url: NEW_URL, role: "caretaker", audiences: { documentAudience: "admins" } });
      await userEvent.click(kind(kinds.other));
      await expect.element(levels().writers).toBeChecked();
      expect(document.querySelector('input[name="audience"][value="admins"]')).toBeNull();
    });

    test("on an ID card nobody is offered Everyone", async () => {
      await openProfile({ url: NEW_URL, role: "owner" });
      await userEvent.click(kind(kinds.other));
      await expect.element(levels().everyone).toBeInTheDocument();
      await userEvent.click(kind(kinds.id));
      expect(document.querySelector('input[name="audience"][value="everyone"]')).toBeNull();
      await expect.element(levels().writers).toBeChecked();
    });

    test("an admin's ID card at an Everyone default starts at Writers and above, as the server would give it", async () => {
      const device = await openProfile({
        url: NEW_URL,
        role: "admin",
        audiences: { documentAudience: "everyone" },
      });
      await pick();
      await userEvent.click(kind(kinds.id));
      await expect.element(levels().writers).toBeChecked();
      await userEvent.click(page.getByRole("button", { name: "Save" }));
      await expect.poll(() => device.calls.of("documents.begin")).toHaveLength(1);
      expect(device.calls.of("documents.begin")[0]).toMatchObject({ audience: "writers" });
    });
  });
});

describe("documents", () => {
  // The profile's Documents band: a writer sees every kind and Add; a viewer
  // sees only the DNR and "other" documents, never an ID or insurance card, and
  // no Add. A photo shows its decrypted preview, a PDF its icon.

  const SEEDS = [
    { id: "5b0c4e10-8a21-4c7e-9d11-0a1b2c3d4e01", kind: "id", name: "Photo ID" },
    { id: "5b0c4e10-8a21-4c7e-9d11-0a1b2c3d4e02", kind: "insurance", name: "Insurance card" },
    {
      id: "5b0c4e10-8a21-4c7e-9d11-0a1b2c3d4e03",
      kind: "directive",
      name: "DNR form",
      mime: "application/pdf",
    },
    { id: "5b0c4e10-8a21-4c7e-9d11-0a1b2c3d4e04", kind: "other", name: "Hearing aid receipt" },
  ] as const;

  const rowOf = (id: string) => getByCss(`[data-document="${id}"]`);
  const names = () => [...document.querySelectorAll("[data-document-name]")].map((el) => el.textContent);

  // Decrypted previews are kept in memory: each test starts without the last one's.
  beforeEach(() => forgetDeviceFiles());

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("the Documents band", () => {
    test("a writer sees all four kinds and Add; a photo shows its decrypted preview, a PDF its icon", async () => {
      await openProfile({ documents: [...SEEDS] });
      await expect.poll(() => names().length).toBe(4);
      expect(names()).toEqual(expect.arrayContaining(SEEDS.map((s) => s.name)));
      await expect.element(page.getByRole("link", { name: /^Add a document/ })).toBeVisible();

      // The photo's preview decrypts to a real image; the PDF has only its icon.
      const photo = rowOf(SEEDS[0].id);
      await expect.element(getByCss("[data-document-preview]", { within: photo })).toBeVisible();
      const img = photo.element().querySelector("img");
      await expect.poll(() => img?.complete && img.naturalWidth > 0).toBe(true);
      const pdf = rowOf(SEEDS[2].id);
      await expect.element(getByCss("[data-document-icon]", { within: pdf })).toBeVisible();
      expect(pdf.element().querySelector("img")).toBeNull();
    });

    test("a viewer sees the DNR and other documents, never an ID or insurance card, and no Add", async () => {
      await openProfile({ role: "viewer", documents: [...SEEDS] });
      await expect.poll(() => names().length).toBe(2);
      expect(names()).toEqual(expect.arrayContaining([SEEDS[2].name, SEEDS[3].name]));
      expect(names()).not.toContain(SEEDS[0].name);
      expect(names()).not.toContain(SEEDS[1].name);
      expect(document.querySelector("[data-add-document]")).toBeNull();
    });

    test("a viewer with only an ID on file sees no band", async () => {
      await openProfile({ role: "viewer", documents: [SEEDS[0]] });
      await expect.element(getByCss("[data-profile-header] h1")).toBeVisible();
      expect(document.querySelector("[data-section=documents]")).toBeNull();
    });

    test("a writer with no documents sees the empty band with Add", async () => {
      await openProfile({ role: "caretaker" });
      await expect.element(getByCss("[data-section=documents] [data-no-documents]")).toBeVisible();
      await expect.element(page.getByRole("link", { name: /^Add a document/ })).toBeVisible();
    });

    test("a preview whose download fails keeps the icon and is reported", async () => {
      const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
      // Links into a store that has lost the preview's object, so its download answers 404.
      const lost = newDocumentStore();
      const stored = await sealDocument(lost, SEEDS[0]);
      lost.documents.push(stored);
      lost.objects.delete(stored.previewKey!);
      const lostLinks = documentHandlers(lost, "owner", async () => {})["documents.links"];
      await openProfile({ documents: [SEEDS[0]], api: { "documents.links": lostLinks } });

      await expect
        .poll(() => error.mock.calls.some(([message]) => String(message).includes(SEEDS[0].id)))
        .toBe(true);
      await expect.element(getByCss("[data-document-icon]", { within: rowOf(SEEDS[0].id) })).toBeVisible();
      expect(rowOf(SEEDS[0].id).element().querySelector("img")).toBeNull();
    });
  });
});

describe("document view", () => {
  // One document's sheet: a photo decrypted and shown, a PDF decrypted into a
  // blob URL its Open hands to a new tab, and a file whose bytes aren't its
  // type refused. Writers remove it with Undo; a viewer sees no Remove. Fictional drawn images and PDFs only.

  const PHOTO = { id: "6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f11", kind: "directive", name: "DNR 2026" } as const;
  const PDF = {
    id: "6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f12",
    kind: "other",
    name: "Care plan",
    mime: "application/pdf",
  } as const;

  const { view } = profilePages.text.documents;
  const urlOf = (id: string) => appUrls.document(TEST_GROUP.id, id);
  const rowOf = (id: string) => document.querySelector(`[data-section=documents] [data-document="${id}"]`);
  const sheet = () => document.querySelector("[role=dialog] [data-document-view]");

  describe("opening a document", () => {
    test("a photo opened from the band shows the decrypted file, not its preview", async () => {
      await openProfile({ documents: [PHOTO] });
      const link = await found(() => rowOf(PHOTO.id)?.querySelector("a"));
      await userEvent.click(link);
      const img = await found(() => sheet()?.querySelector<HTMLImageElement>("img[data-document-image]"));
      await expect.poll(() => img.complete && img.naturalWidth > 0).toBe(true);
      // The seeded file is drawn 320 wide, its preview 64.
      expect(img.naturalWidth).toBe(320);
      expect(img.src.startsWith("blob:")).toBe(true);
    });

    test("a PDF's Open is a new tab's blob URL of application/pdf holding the decrypted file", async () => {
      await openProfile({ url: urlOf(PDF.id), documents: [PDF] });
      const open = await found(() => sheet()?.querySelector<HTMLAnchorElement>("a[data-open-document]"));
      expect(open.target).toBe("_blank");
      expect(open.href.startsWith("blob:")).toBe(true);
      const blob = await (await fetch(open.href)).blob();
      expect(blob.type).toBe("application/pdf");
      expect(new Uint8Array(await blob.arrayBuffer())).toEqual(tinyPdf());
    });

    test("a file whose bytes aren't its type is refused: no image, no Open", async () => {
      await openProfile({
        url: urlOf(PHOTO.id),
        documents: [{ ...PHOTO, mime: "image/jpeg", bytes: tinyPdf(), preview: null }],
      });
      await expect.element(getByCss("[role=dialog] [data-document-refused=mismatch]")).toBeVisible();
      expect(sheet()?.querySelector("img, a[data-open-document]")).toBeNull();
    });
  });

  describe("removing a document", () => {
    test("a writer's Remove takes it off the band, and the toast's Undo brings it back", async () => {
      const device = await openProfile({ url: urlOf(PHOTO.id), documents: [PHOTO, PDF] });
      await userEvent.click(page.getByRole("button", { name: view.remove }));
      await expect.poll(() => !sheet() && device.location()).toBe(PROFILE_URL);
      await expect.poll(() => rowOf(PHOTO.id)).toBeNull();
      expect(rowOf(PDF.id)).not.toBeNull();

      const label = profilePages.text.undo.documentRemoved.replace("{{name}}", PHOTO.name);
      await userEvent.click(
        page.getByRole("alertdialog", { name: label }).getByRole("button", { name: "Undo" }),
      );
      await expect.poll(() => rowOf(PHOTO.id)).not.toBeNull();
      expect(device.server.documents.documents.find((d) => d.id === PHOTO.id)?.deletedAt).toBeNull();
    });

    test("after a refused Remove, the document vanishing from the device shows the gone notice", async () => {
      const device = await openProfile({
        url: urlOf(PHOTO.id),
        documents: [PHOTO],
        api: { "documents.remove": () => refusal("documentService:notAllowed") },
      });
      await userEvent.click(page.getByRole("button", { name: view.remove }));
      await expect.poll(() => device.calls.of("documents.remove").length).toBe(1);
      await expect
        .poll(() => document.querySelector("[role=dialog] [role=alert]:not(:empty)"))
        .not.toBeNull();
      // Another device removes it: the row goes from this one.
      const stored = device.server.documents.documents.find((d) => d.id === PHOTO.id)!;
      stored.deletedAt = "2026-12-01T00:00:00.000Z";
      await device.sync(rowsFor(device.server, "owner"));
      await expect.element(getByCss("[role=dialog] [data-document-gone]")).toBeVisible();
    });

    test("a viewer opens a DNR with no Remove", async () => {
      await openProfile({ role: "viewer", url: urlOf(PHOTO.id), documents: [PHOTO] });
      const img = await found(() => sheet()?.querySelector<HTMLImageElement>("img[data-document-image]"));
      await expect.poll(() => img.complete && img.naturalWidth > 0).toBe(true);
      expect(document.querySelector("[data-remove-document]")).toBeNull();
    });
  });

  describe("removed files", () => {
    const DAY = 86_400_000;
    const gone = (days: number) => new Date(Date.now() - days * DAY).toISOString();
    const REMOVED = { ...PHOTO, deletedAt: gone(3), updatedBy: SAM.id };
    const { removed } = profilePages.text.documents;
    const toggle = () => document.querySelector<HTMLElement>("[data-removed-toggle]");
    const restore = () =>
      page.getByRole("button", { name: removed.restoreLabel.replace("{{name}}", PHOTO.name) });

    test("an owner brings back a file another member removed, with nothing else in the section", async () => {
      const device = await openProfile({
        documents: [REMOVED, { name: "Old scan", deletedAt: gone(31), updatedBy: SAM.id }],
      });
      await userEvent.click(await found(toggle));
      const list = document.querySelector("[data-removed-files]")!;
      expect(list.querySelectorAll("[data-removed-file]")).toHaveLength(1);
      expect(list.textContent).toContain(SAM.name);
      await userEvent.click(restore());
      await expect.poll(() => rowOf(PHOTO.id)).not.toBeNull();
      await expect.poll(toggle).toBeNull();
      expect(device.calls.of("documents.restore")).toEqual([{ id: PHOTO.id }]);
    });

    test("a refused restore says why and keeps the file there", async () => {
      await openProfile({
        documents: [REMOVED],
        api: { "documents.restore": () => refusal("documentService:notFound") },
      });
      const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
      await userEvent.click(await found(toggle));
      await userEvent.click(restore());
      await found(() => document.querySelector("[data-removed-files] [role=alert]"));
      expect(document.querySelector("[data-removed-file]")).not.toBeNull();
      log.mockRestore();
    });

    test("offline, the list is there and Restore waits for a connection", async () => {
      await openProfile({ documents: [REMOVED], connected: false });
      await userEvent.click(await found(toggle));
      await expect.element(restore()).toBeDisabled();
      expect(document.querySelector("[data-removed-files]")?.textContent).toContain(removed.offline);
    });

    test.each(["caretaker", "viewer"] as const)("a %s has no such list", async (role) => {
      const device = await openProfile({ role, documents: [PDF, REMOVED] });
      await found(() => rowOf(PDF.id));
      await device.settle();
      expect(toggle()).toBeNull();
    });
  });
});

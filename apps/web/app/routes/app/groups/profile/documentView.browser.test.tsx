import { profilePages } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { refusal } from "../../../../../test/api";
import { TEST_GROUP } from "../../../../../test/fixtures";
import { found } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { tinyPdf } from "./documentsWorld";
import { openProfile, PROFILE_URL, rowsFor } from "./profileWorld";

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
    await expect.poll(() => document.querySelector("[role=dialog] [role=alert]:not(:empty)")).not.toBeNull();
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

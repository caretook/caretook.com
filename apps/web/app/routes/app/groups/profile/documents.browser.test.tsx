import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { getByCss } from "../../../../../test/locators";
import { forgetDeviceFiles } from "~/lib/documents/deviceFiles";
import { documentHandlers, newDocumentStore, sealDocument } from "./documentsWorld";
import { openProfile } from "./profileWorld";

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

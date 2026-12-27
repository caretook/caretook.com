import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { appUrls } from "~/lib/app-shell/appUrls";
import {
  drawnJpeg,
  GROUP_KEY,
  newDocumentStore,
  sealDocument,
  tinyPdf,
  type SeededDocument,
} from "~/routes/app/groups/profile/documentsWorld";
import { openProfile } from "~/routes/app/groups/profile/profileWorld";
import { TEST_GROUP, TEST_USER } from "../../../test/fixtures";
import { found } from "../../../test/found";
import { getByCss } from "../../../test/locators";
import { forgetDeviceFiles, keep } from "./deviceFiles";
import { newFileKey, unwrapFileKey } from "./documentFile";

// Opening a kept file: with the network refusing, the sheet and the band's
// preview come from the device's own copy, and a kept file whose bytes aren't
// its row's type is still refused; a kept copy that won't open is logged and
// the server's is used. Fictional drawn images and PDFs only.

const DNR = { id: "6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f31", kind: "directive", name: "DNR 2026" } as const;
const urlOf = (id: string) => appUrls.document(TEST_GROUP.id, id);
const sheet = () => document.querySelector("[role=dialog] [data-document-view]");
const thumb = () =>
  found(() =>
    document.querySelector<HTMLImageElement>(`[data-document="${DNR.id}"] img[data-document-preview]`),
  );
const unreachable = () => {
  throw new TypeError("Failed to fetch (offline)");
};
const offline = { "documents.links": unreachable, "documents.previewLinks": unreachable };

/**
 * Keep `seed` on the device for the test user as the keeper does: the sealed
 * objects and their plain file key (`wrongKey`: a key that doesn't open them).
 */
const keepOnDevice = async (seed: SeededDocument & { id: string }, { wrongKey = false } = {}) => {
  const store = newDocumentStore();
  const stored = await sealDocument(store, seed);
  await keep({
    userId: TEST_USER.id,
    id: stored.id,
    groupId: TEST_GROUP.id,
    mime: stored.mime,
    file: store.objects.get(stored.fileKey)!,
    preview: stored.previewKey ? store.objects.get(stored.previewKey)! : null,
    fileKey: wrongKey ? newFileKey() : await unwrapFileKey(GROUP_KEY, stored.wrappedKey, stored.id),
  });
};

beforeEach(() => forgetDeviceFiles());
afterEach(() => vi.restoreAllMocks());

describe("opening a kept file", () => {
  test("offline, the sheet shows the kept file with no download", async () => {
    // The kept copy is drawn 200 wide; the server's (never reached) is 320.
    await keepOnDevice({ ...DNR, bytes: await drawnJpeg(200, 120), preview: await drawnJpeg(48, 30) });
    const device = await openProfile({ url: urlOf(DNR.id), documents: [DNR], api: offline });

    const img = await found(() => sheet()?.querySelector<HTMLImageElement>("img[data-document-image]"));
    await expect.poll(() => img.complete && img.naturalWidth > 0).toBe(true);
    expect(img.naturalWidth).toBe(200);
    expect(device.calls.of("documents.links").length).toBe(0);
  });

  test("offline, the band's preview is the kept one", async () => {
    await keepOnDevice({ ...DNR, bytes: await drawnJpeg(200, 120), preview: await drawnJpeg(48, 30) });
    await openProfile({ documents: [DNR], api: offline });
    const img = await thumb();
    await expect.poll(() => img.complete && img.naturalWidth).toBe(48);
  });

  test("a kept file whose bytes aren't its row's type is refused", async () => {
    await keepOnDevice({ ...DNR, mime: "image/jpeg", bytes: tinyPdf(), preview: null });
    await openProfile({ url: urlOf(DNR.id), documents: [DNR], api: offline });
    await expect.element(getByCss("[role=dialog] [data-document-refused=mismatch]")).toBeVisible();
    expect(sheet()?.querySelector("img, a[data-open-document]")).toBeNull();
  });

  test("a kept preview that won't open is logged by id, and the server's shows", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await keepOnDevice({ ...DNR, preview: await drawnJpeg(48, 30) }, { wrongKey: true });
    // Online, the server's preview is drawn 64 wide.
    await openProfile({ documents: [DNR] });
    const img = await thumb();
    await expect.poll(() => img.complete && img.naturalWidth).toBe(64);
    expect(logged.mock.calls.some(([message]) => String(message).includes(DNR.id))).toBe(true);
  });
});

import { describe, expect, test } from "vitest";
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
import { unwrapFileKey } from "./documentFile";

// Opening a kept file with the network refusing: the sheet and the band's
// preview come from the device's own copy, and a kept file whose bytes aren't
// its row's type is still refused. Fictional drawn images and PDFs only.

const DNR = { id: "6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f31", kind: "directive", name: "DNR 2026" } as const;
const urlOf = (id: string) => appUrls.document(TEST_GROUP.id, id);
const sheet = () => document.querySelector("[role=dialog] [data-document-view]");
const offline = {
  "documents.links": () => {
    throw new TypeError("Failed to fetch (offline)");
  },
};

/** Keep `seed` on the device for the test user as the keeper does: the sealed objects and their plain file key. */
const keepOnDevice = async (seed: SeededDocument & { id: string }) => {
  const store = newDocumentStore();
  const stored = await sealDocument(store, seed);
  await keep({
    userId: TEST_USER.id,
    id: stored.id,
    groupId: TEST_GROUP.id,
    mime: stored.mime,
    file: store.objects.get(stored.fileKey)!,
    preview: stored.previewKey ? store.objects.get(stored.previewKey)! : null,
    fileKey: await unwrapFileKey(GROUP_KEY, stored.wrappedKey, stored.id),
  });
};

describe("opening a kept file offline", () => {
  test("the sheet shows the kept file and the band its kept preview, with no download", async () => {
    await forgetDeviceFiles();
    // The kept copy is drawn 200 wide with a 48 wide preview; the server's (never reached) differs.
    await keepOnDevice({ ...DNR, bytes: await drawnJpeg(200, 120), preview: await drawnJpeg(48, 30) });
    const device = await openProfile({ url: urlOf(DNR.id), documents: [DNR], api: offline });

    const img = await found(() => sheet()?.querySelector<HTMLImageElement>("img[data-document-image]"));
    await expect.poll(() => img.complete && img.naturalWidth > 0).toBe(true);
    expect(img.naturalWidth).toBe(200);
    expect(device.calls.of("documents.links").length).toBe(0);
  });

  test("the band's preview is the kept one", async () => {
    await forgetDeviceFiles();
    await keepOnDevice({ ...DNR, bytes: await drawnJpeg(200, 120), preview: await drawnJpeg(48, 30) });
    await openProfile({ documents: [DNR], api: offline });
    const thumb = await found(() =>
      document.querySelector<HTMLImageElement>(`[data-document="${DNR.id}"] img[data-document-preview]`),
    );
    await expect.poll(() => thumb.complete && thumb.naturalWidth).toBe(48);
  });

  test("a kept file whose bytes aren't its row's type is refused", async () => {
    await forgetDeviceFiles();
    await keepOnDevice({ ...DNR, mime: "image/jpeg", bytes: tinyPdf(), preview: null });
    await openProfile({ url: urlOf(DNR.id), documents: [DNR], api: offline });
    await expect.element(getByCss("[role=dialog] [data-document-refused=mismatch]")).toBeVisible();
    expect(sheet()?.querySelector("img, a[data-open-document]")).toBeNull();
  });
});

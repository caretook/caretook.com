import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  documentHandlers,
  drawnJpeg,
  newDocumentStore,
  sealDocument,
} from "~/routes/app/groups/profile/documentsWorld";
import { openProfile } from "~/routes/app/groups/profile/profileWorld";
import { newId, TEST_GROUP, TEST_USER } from "../../../test/fixtures";
import { found } from "../../../test/found";
import { forgetDeviceFiles, keep, rememberedPreview } from "./deviceFiles";
import { unwrapFileKey } from "./documentFile";
import { loadPreview } from "./openDocument";
import { startLooking } from "./previewLinks";
import { GROUP_KEY } from "~/routes/app/groups/profile/documentsWorld";

// A thumbnail's preview: a kept file's preview opens without the file, a
// second load comes from memory (no server call), a page's new ones ask for
// their links in one call, and the memory goes with
// the device's files, even for a load still fetching when they went. A
// document sharing another's stored bytes opens them under that one's id.
// Fictional drawn images only.

const DNR = { id: "6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f31", kind: "directive", name: "DNR 2026" } as const;
/** The document whose stored bytes a copy shares: its file and preview are sealed under this id. */
const TEMPLATE_ID = "0b7e9c3a-4d21-4f6e-8a15-7c2d9e4f1a60";
const thumb = () =>
  found(() =>
    document.querySelector<HTMLImageElement>(`[data-document="${DNR.id}"] img[data-document-preview]`),
  );
const offline = {
  "documents.previewLinks": () => {
    throw new TypeError("Failed to fetch (offline)");
  },
};

beforeEach(() => forgetDeviceFiles());
afterEach(() => vi.restoreAllMocks());

describe("loading a preview", () => {
  test("a kept file's preview loads though its sealed file won't open", async () => {
    const store = newDocumentStore();
    const stored = await sealDocument(store, { ...DNR, preview: await drawnJpeg(48, 30) });
    await keep({
      userId: TEST_USER.id,
      id: stored.id,
      groupId: TEST_GROUP.id,
      mime: stored.mime,
      // The file's bytes are garbage: opening the file would throw.
      file: new Uint8Array(64).fill(1),
      preview: store.objects.get(stored.previewKey!)!,
      fileKey: await unwrapFileKey(GROUP_KEY, stored.wrappedKey, stored.id),
    });
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await openProfile({ documents: [DNR], api: offline });
    const img = await thumb();
    await expect.poll(() => img.complete && img.naturalWidth).toBe(48);
    expect(logged).not.toHaveBeenCalled();
  });

  test("a copy's preview opens from the server's bytes sealed under the id it names", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await openProfile({ documents: [{ ...DNR, sealedAs: TEMPLATE_ID }] });
    const img = await thumb();
    await expect.poll(() => img.complete && img.naturalWidth).toBe(64);
    expect(logged).not.toHaveBeenCalled();
  });

  test("a copy's kept preview opens offline under the id it names", async () => {
    const store = newDocumentStore();
    const stored = await sealDocument(store, {
      ...DNR,
      sealedAs: TEMPLATE_ID,
      preview: await drawnJpeg(48, 30),
    });
    await keep({
      userId: TEST_USER.id,
      id: stored.id,
      groupId: TEST_GROUP.id,
      mime: stored.mime,
      file: store.objects.get(stored.fileKey)!,
      preview: store.objects.get(stored.previewKey!)!,
      // The file key is wrapped under the document's own id, not the one its bytes were sealed under.
      fileKey: await unwrapFileKey(GROUP_KEY, stored.wrappedKey, stored.id),
    });
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await openProfile({ documents: [{ ...DNR, sealedAs: TEMPLATE_ID }], api: offline });
    const img = await thumb();
    await expect.poll(() => img.complete && img.naturalWidth).toBe(48);
    expect(logged).not.toHaveBeenCalled();
  });

  test("a second load makes no server call, and forgetting the device's files empties the memory", async () => {
    const device = await openProfile({ documents: [DNR] });
    const img = await thumb();
    await expect.poll(() => img.complete && img.naturalWidth).toBe(64);
    const row = device.server.documents.documents[0]!;
    const asked = device.calls.of("documents.previewLinks").length;
    expect(asked).toBeGreaterThan(0);

    const remembered = rememberedPreview(TEST_USER.id, DNR.id);
    expect(remembered).toBeDefined();
    const again = await loadPreview({
      id: row.id,
      groupId: TEST_GROUP.id,
      previewKey: row.previewKey,
      wrappedKey: row.wrappedKey,
      sealedAs: row.sealedAs,
    });
    expect(again).toBe(remembered);
    expect(device.calls.of("documents.previewLinks").length).toBe(asked);

    // Another user's id misses it.
    expect(rememberedPreview("0d4c2a10-5b7e-4c1f-9a3d-6e8f1b2c3d4e", DNR.id)).toBeUndefined();

    await forgetDeviceFiles({ keepWaiting: true });
    expect(rememberedPreview(TEST_USER.id, DNR.id)).toBeUndefined();
  });

  test("ten new pictures ask in one call, without the one kept on the device; one left out keeps its icon", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const store = newDocumentStore();
    const kept = await sealDocument(store, { ...DNR, preview: await drawnJpeg(48, 30) });
    await keep({
      userId: TEST_USER.id,
      id: kept.id,
      groupId: TEST_GROUP.id,
      mime: kept.mime,
      file: store.objects.get(kept.fileKey)!,
      preview: store.objects.get(kept.previewKey!)!,
      fileKey: await unwrapFileKey(GROUP_KEY, kept.wrappedKey, kept.id),
    });
    const fresh = Array.from({ length: 10 }, (_, i) => ({ ...DNR, id: newId(), name: `Scan ${i + 1}` }));
    const [leftOut, ...others] = fresh.map((seed) => seed.id);
    const opened = openProfile({
      documents: [DNR, ...fresh],
      api: {
        "documents.previewLinks": async (input: unknown) => {
          const { ids } = input as { ids: string[] };
          const { server } = await opened;
          const answer = documentHandlers(server.documents, "owner", () => Promise.resolve());
          return answer["documents.previewLinks"]({ ids: ids.filter((id) => id !== leftOut) });
        },
      },
    });
    const device = await opened;
    const pictures = () =>
      [...document.querySelectorAll<HTMLImageElement>("[data-document] img[data-document-preview]")]
        .filter((img) => img.complete && img.naturalWidth > 0)
        .map((img) => img.closest<HTMLElement>("[data-document]")!.dataset.document);
    await expect.poll(() => pictures().sort()).toEqual([DNR.id, ...others].sort());
    expect(document.querySelector(`[data-document="${leftOut}"] [data-document-icon]`)).not.toBeNull();

    const calls = device.calls.of("documents.previewLinks") as { ids: string[] }[];
    expect(calls.map(({ ids }) => [...ids].sort())).toEqual([fresh.map((seed) => seed.id).sort()]);
  });

  test("a look at the device's copy that never ends doesn't hold the others' links", async () => {
    const stuck = startLooking();
    try {
      await openProfile({ documents: [DNR] });
      const img = await thumb();
      await expect.poll(() => img.complete && img.naturalWidth).toBe(64);
    } finally {
      stuck.done();
    }
  });

  test("a server preview that arrives after the device's files are forgotten isn't remembered", async () => {
    const device = await openProfile({ documents: [DNR] });
    await thumb();
    const row = device.server.documents.documents[0]!;
    await forgetDeviceFiles({ keepWaiting: true });

    // Hold the preview's link until the files are forgotten again (a sign-out mid-load).
    const inner = window.fetch.bind(window);
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    let asked = false;
    window.fetch = async (input, init) => {
      if (String(input instanceof Request ? input.url : input).includes("/rpc/documents/previewLinks")) {
        asked = true;
        await held;
      }
      return inner(input, init);
    };
    try {
      const loading = loadPreview({
        id: row.id,
        groupId: TEST_GROUP.id,
        previewKey: row.previewKey,
        wrappedKey: row.wrappedKey,
        sealedAs: row.sealedAs,
      });
      await expect.poll(() => asked).toBe(true);
      await forgetDeviceFiles({ keepWaiting: true });
      release();
      expect(await loading).not.toBeNull();
      expect(rememberedPreview(TEST_USER.id, DNR.id)).toBeUndefined();
    } finally {
      window.fetch = inner;
    }
  });
});

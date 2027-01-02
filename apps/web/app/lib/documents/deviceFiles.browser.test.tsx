import { beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { forgetUserData } from "../auth/forgetUserData";
import {
  changeKeepList,
  DEVICE_FILES_DB,
  forgetDeviceFiles,
  keep,
  kept,
  keptIds,
  markRefused,
  openKept,
  putBackWaiting,
  takeWaiting,
  wait,
  waiting,
  type KeptFileIn,
} from "./deviceFiles";
import { FILE_AAD, newFileKey, PREVIEW_AAD, seal } from "./documentFile";

// The device file store in real Chromium: its IndexedDB and Web Crypto. Every
// file is a few fictional bytes sealed here as the server's store holds them.

const ROBIN = "5d1c2a3b-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const SAM = "6e2d3b4c-5f6a-4b7c-9d8e-0f1a2b3c4d5e";
const GROUP = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";

const text = (s: string) => new TextEncoder().encode(s);
const PDF = text("%PDF-1.4\n% Fictional discharge paper for Aunt Mabel\n%%EOF\n");
const PREVIEW = text("a fictional preview");

const sealed = async (userId: string, id = crypto.randomUUID()): Promise<KeptFileIn> => {
  const fileKey = newFileKey();
  return {
    userId,
    id,
    groupId: GROUP,
    mime: "application/pdf",
    file: await seal(fileKey, PDF, FILE_AAD(id)),
    preview: await seal(fileKey, PREVIEW, PREVIEW_AAD(id)),
    fileKey,
  };
};

const waitingFile = async (userId: string) => ({
  ...(await sealed(userId)),
  target: { kind: "directive" as const },
  name: "DNR form",
});

/** The record under `key` in the device store, read straight from IndexedDB. */
const storedInDevice = (key: IDBValidKey) =>
  new Promise<unknown>((resolve, reject) => {
    const request = indexedDB.open(DEVICE_FILES_DB);
    request.onerror = () => reject(request.error ?? new Error("open failed"));
    request.onsuccess = () => {
      const db = request.result;
      const get = db.transaction("device").objectStore("device").get(key);
      get.onerror = () => reject(get.error ?? new Error("get failed"));
      get.onsuccess = () => {
        db.close();
        resolve(get.result);
      };
    };
  });
const storedDeviceKey = async () => (await storedInDevice("key")) as CryptoKey;

beforeEach(() => forgetDeviceFiles());

describe("the device file store", () => {
  test("a kept file opens to its plain bytes, its file key stored only sealed", async () => {
    const record = await sealed(ROBIN);
    await keep(record);

    const opened = await openKept(ROBIN, record.id);
    expect(opened?.mime).toBe("application/pdf");
    expect([...(opened?.file ?? [])]).toEqual([...PDF]);
    expect([...(opened?.preview ?? [])]).toEqual([...PREVIEW]);

    const stored = await kept(ROBIN, record.id);
    expect(stored).not.toHaveProperty("fileKey");
    expect([...(stored?.sealedKey ?? [])]).not.toEqual([...record.fileKey]);
    expect(Object.values(stored ?? {})).not.toContainEqual(record.fileKey);
  });

  test("the device key can't be read out", async () => {
    await keep(await sealed(ROBIN));
    const key = await storedDeviceKey();
    expect(key.extractable).toBe(false);
    await expect(crypto.subtle.exportKey("raw", key)).rejects.toThrow();
  });

  test("one user's files aren't another's", async () => {
    const theirs = await sealed(ROBIN);
    await keep(theirs);
    const queued = await waitingFile(ROBIN);
    expect(await wait(queued)).toBe(true);

    expect(await kept(SAM, theirs.id)).toBeNull();
    expect(await openKept(SAM, theirs.id)).toBeNull();
    expect(await openKept(SAM, queued.id)).toBeNull();
    expect(await keptIds(SAM)).toEqual([]);
    expect(await waiting(SAM)).toEqual([]);
    // The owner's waiting file opens for its row's preview, and keeps its refusal.
    expect([...((await openKept(ROBIN, queued.id))?.file ?? [])]).toEqual([...PDF]);
    await markRefused(ROBIN, queued.id, "groupFull");
    expect((await waiting(ROBIN)).map((entry) => [entry.id, entry.refused])).toEqual([
      [queued.id, "groupFull"],
    ]);
  });

  test("files added in the same moment wait in the order they were added", async () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-01-01T12:00:00Z"));
    onTestFinished(() => clock.mockRestore());
    const ids = ["c", "b", "a"].map((first) => `${first}${SAM.slice(1)}`);
    for (const id of ids) await wait({ ...(await waitingFile(ROBIN)), id });
    expect((await waiting(ROBIN)).map(({ id }) => id)).toEqual(ids);
  });

  test("the keep list holds only document ids, and stays through a wipe", async () => {
    const userId = crypto.randomUUID();
    const ids = [crypto.randomUUID(), crypto.randomUUID()];
    for (const id of ids) await changeKeepList(userId, id, true);
    expect(await storedInDevice(["keep", userId])).toStrictEqual(ids);
    await forgetDeviceFiles();
    expect(await storedInDevice(["keep", userId])).toStrictEqual(ids);
  });

  describe("forgetting", () => {
    const fill = async () => {
      for (const userId of [ROBIN, SAM]) {
        await keep(await sealed(userId));
        await wait(await waitingFile(userId));
      }
    };
    const left = async () => ({
      kept: [...(await keptIds(ROBIN)), ...(await keptIds(SAM))].length,
      waiting: { robin: (await waiting(ROBIN)).length, sam: (await waiting(SAM)).length },
    });

    test("with nothing spared, everything goes", async () => {
      await fill();
      await forgetDeviceFiles();
      expect(await left()).toEqual({ kept: 0, waiting: { robin: 0, sam: 0 } });
    });

    test("sparing one person (through forgetUserData), only their waiting files stay", async () => {
      await fill();
      await forgetUserData({ keepPending: { of: ROBIN } });
      expect(await left()).toEqual({ kept: 0, waiting: { robin: 1, sam: 0 } });
      // Still openable: the device key stays.
      const [entry] = await waiting(ROBIN);
      expect(await openKept(ROBIN, entry?.id ?? "")).not.toBeNull();
    });

    test("sparing everyone, every waiting file stays", async () => {
      await fill();
      await forgetDeviceFiles({ keepWaiting: true });
      expect(await left()).toEqual({ kept: 0, waiting: { robin: 1, sam: 1 } });
    });

    test("a file being stored as the wipe starts isn't left behind", async () => {
      const storing = keep(await sealed(ROBIN));
      const forgetting = forgetDeviceFiles();
      await Promise.all([storing, forgetting]);
      expect(await keptIds(ROBIN)).toEqual([]);
    });

    test("a file being put back as the wipe starts isn't left behind, however far it has got", async () => {
      for (let turns = 0; turns < 12; turns++) {
        const file = await waitingFile(ROBIN);
        await wait(file);
        const taken = await takeWaiting(ROBIN, file.id);
        const putting = putBackWaiting(taken!);
        for (let turn = 0; turn < turns; turn++) await Promise.resolve();
        await Promise.all([putting, forgetDeviceFiles()]);
        expect(await waiting(ROBIN), `after ${turns} turns`).toEqual([]);
      }
    });
  });
});

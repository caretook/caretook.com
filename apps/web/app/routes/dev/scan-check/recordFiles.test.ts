import type { ScanRecording } from "~/lib/scan/recording";
import type { HeldPhoto } from "./recordSession";

import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseRecording, RECORDING_KIND } from "~/lib/scan/recording";
import { countRecordings, forgetPulled, saveRecording } from "./recordFiles";

// The phone's folders, stood in: a directory and a path to a file's text, and what refuses to be read or written.
const ONE = "0f8fad5b-d9cb-469f-a165-70867728950e.json";
const TWO = "7c9e6679-7425-40de-944b-e07fc1f90ae7.json";
const photoOf = (name: string) => `${name.slice(0, 36)}-1.jpg`;
const KEPT = "LIBRARY/Application Support/scan-recordings";
const OLD = "CACHE/scan-recordings";
const phone = {
  files: {} as Record<string, string>,
  refused: new Set<string>(),
  excluded: true as boolean | null,
  platform: "ios",
};
type At = { directory: string; path: string };
const at = ({ directory, path }: At) => (path ? `${directory}/${path}` : directory);
const refuse = (path: string) => phone.refused.has(path) && Promise.reject(new Error(`can't touch ${path}`));
vi.mock("./displayTry", () => ({
  outOfBackups: () => {
    // The phone makes the folder as it is asked.
    if (phone.excluded !== null) phone.files[`${KEPT}/.made`] ??= "";
    return Promise.resolve(phone.excluded);
  },
}));
vi.mock("~/lib/native/platform", () => ({ nativePlatform: () => phone.platform }));
vi.mock("@capacitor/filesystem", () => ({
  Directory: { Cache: "CACHE", Library: "LIBRARY" },
  Encoding: { UTF8: "utf8" },
  Filesystem: {
    readdir: (where: At) => {
      const folder = at(where);
      const inside = Object.keys(phone.files).filter((path) => path.startsWith(`${folder}/`));
      const names = new Set(inside.map((path) => path.slice(folder.length + 1).split("/")[0]!));
      return refuse(folder) || Promise.resolve({ files: [...names].map((name) => ({ name })) });
    },
    readFile: (where: At) => refuse(at(where)) || Promise.resolve({ data: phone.files[at(where)] }),
    writeFile: ({ data, encoding, ...where }: At & { data: string; encoding?: string }) => {
      if (phone.refused.has(at(where).slice(-4))) return Promise.reject(new Error("the phone is full"));
      phone.files[at(where)] = encoding ? data : atob(data);
      return Promise.resolve();
    },
    deleteFile: (where: At) => {
      const no = refuse(at(where));
      if (no) return no;
      delete phone.files[at(where)];
      return Promise.resolve();
    },
    rename: (move: { from: string; to: string; directory: string; toDirectory: string }) => {
      const from = `${move.directory}/${move.from}`;
      phone.files[`${move.toDirectory}/${move.to}`] = phone.files[from]!;
      delete phone.files[from];
      return Promise.resolve();
    },
  },
}));

beforeEach(() => {
  phone.files = { "CACHE/WebKit/x": "" };
  phone.refused = new Set();
  phone.excluded = true;
  phone.platform = "ios";
});
const kept = (folder = KEPT) =>
  Object.keys(phone.files)
    .filter((path) => path.startsWith(`${folder}/`) && !path.endsWith(".made"))
    .map((path) => path.slice(folder.length + 1))
    .sort();

const RECORDING: ScanRecording = {
  kind: RECORDING_KIND,
  version: 1,
  day: "2026-12-23",
  frames: [],
  reads: [],
};
const held = (bytes: number[]): HeldPhoto => ({
  picture: new Blob([new Uint8Array(bytes)], { type: "image/jpeg" }),
  seen: {
    at: 5,
    live: true,
    taken: true,
    lit: true,
    text: { lines: [{ text: "Protein 3.5g" }], barcodes: [] },
  },
});

describe("a recording saved", () => {
  it("is one file, each photo in another beside it as it came, and says which and how to tell it is whole", async () => {
    await saveRecording(RECORDING, [held([255, 216, 0, 128]), held([1, 2])]);
    const names = kept();
    const id = names[0]!.slice(0, 36);
    expect(names).toEqual([`${id}-1.jpg`, `${id}-2.jpg`, `${id}.json`]);
    expect(phone.files[`${KEPT}/${id}-1.jpg`]).toBe(String.fromCharCode(255, 216, 0, 128));
    const parsed = parseRecording(phone.files[`${KEPT}/${id}.json`]!);
    if ("error" in parsed) throw new Error(parsed.error);
    expect(parsed.recording.photos?.[0]).toMatchObject({
      file: `${id}-1.jpg`,
      bytes: 4,
      sha256: createHash("sha256")
        .update(new Uint8Array([255, 216, 0, 128]))
        .digest("hex"),
      text: { lines: [{ text: "Protein 3.5g" }] },
    });
    expect(await countRecordings()).toBe(1);
  });

  it("is saved whole or not at all", async () => {
    phone.refused.add("json");
    await expect(saveRecording(RECORDING, [held([1, 2])])).rejects.toThrow(/full/);
    expect(kept()).toEqual([]);
  });

  it("is never written where an iPhone doesn't say that no backup takes it", async () => {
    for (const said of [false, null]) {
      phone.excluded = said;
      await expect(saveRecording(RECORDING, [held([1])])).rejects.toThrow(/backups/);
      expect(kept()).toEqual([]);
    }
  });
});

describe("the recordings on the phone", () => {
  it("are none before the first is saved, with no list to clear", async () => {
    expect(await countRecordings()).toBe(0);
    expect(await forgetPulled()).toBe(0);
  });

  it("are counted, and the ones a pull named are deleted with their photos and its list", async () => {
    for (const name of [ONE, TWO, photoOf(ONE), photoOf(TWO)]) phone.files[`${KEPT}/${name}`] = "{}";
    phone.files[`${KEPT}/pulled.json`] = JSON.stringify([ONE, "x.json"]);
    expect(await countRecordings()).toBe(2);
    expect(await forgetPulled()).toBe(1);
    expect(kept()).toEqual([photoOf(TWO), TWO].sort());
    expect(await forgetPulled()).toBe(0);
  });

  it("lose a photo whose recording was never saved", async () => {
    phone.files[`${KEPT}/${photoOf(ONE)}`] = "x";
    expect(await forgetPulled()).toBe(0);
    expect(kept()).toEqual([]);
  });

  it("move out of the caches, where the phone may drop them, once what was pulled there is gone", async () => {
    for (const name of [ONE, TWO]) phone.files[`${OLD}/${name}`] = name;
    phone.files[`${OLD}/pulled.json`] = JSON.stringify([ONE]);
    expect(await forgetPulled()).toBe(1);
    expect(kept(OLD)).toEqual([]);
    expect(kept()).toEqual([TWO]);
    expect(phone.files[`${KEPT}/${TWO}`]).toBe(TWO);
  });

  it("stay in the caches of any other phone, which no backup takes", async () => {
    phone.platform = "android";
    await saveRecording(RECORDING);
    expect(kept(OLD)).toHaveLength(1);
    expect(await forgetPulled()).toBe(0);
    expect(await countRecordings()).toBe(1);
  });

  it("are never 'none' when the folder is there and can't be read", async () => {
    phone.files[`${KEPT}/${ONE}`] = "{}";
    phone.refused.add(KEPT);
    await expect(countRecordings()).rejects.toThrow(/can't touch/);
    await expect(forgetPulled()).rejects.toThrow(/can't touch/);
  });

  it("fail loudly on a list that can't be read or parsed, and on a recording that won't delete", async () => {
    phone.files[`${KEPT}/${ONE}`] = "{}";
    phone.files[`${KEPT}/pulled.json`] = "[";
    await expect(forgetPulled()).rejects.toThrow();
    phone.files[`${KEPT}/pulled.json`] = JSON.stringify([ONE]);
    phone.refused.add(`${KEPT}/${ONE}`);
    await expect(forgetPulled()).rejects.toThrow(/can't touch/);
    expect(kept()).toContain("pulled.json");
  });
});

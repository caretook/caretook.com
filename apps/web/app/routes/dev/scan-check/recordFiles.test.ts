import { beforeEach, describe, expect, it, vi } from "vitest";
import { countRecordings, forgetPulled } from "./recordFiles";

// The phone's caches, stood in: a folder name to its files, and what refuses to be read or deleted.
const ONE = "0f8fad5b-d9cb-469f-a165-70867728950e.json";
const TWO = "7c9e6679-7425-40de-944b-e07fc1f90ae7.json";
const phone = {
  folders: {} as Record<string, Record<string, string>>,
  unreadable: new Set<string>(),
};
vi.mock("@capacitor/filesystem", () => ({
  Directory: { Cache: "CACHE" },
  Encoding: { UTF8: "utf8" },
  Filesystem: {
    readdir: ({ path }: { path: string }) => {
      if (phone.unreadable.has(path)) return Promise.reject(new Error(`can't list ${path}`));
      if (path === "")
        return Promise.resolve({ files: Object.keys(phone.folders).map((name) => ({ name })) });
      const folder = phone.folders[path];
      if (!folder) return Promise.reject(new Error("no such folder"));
      return Promise.resolve({ files: Object.keys(folder).map((name) => ({ name })) });
    },
    readFile: ({ path }: { path: string }) => {
      const [folder = "", name = ""] = path.split("/");
      if (phone.unreadable.has(path)) return Promise.reject(new Error(`can't read ${path}`));
      return Promise.resolve({ data: phone.folders[folder]?.[name] ?? "" });
    },
    deleteFile: ({ path }: { path: string }) => {
      const [folder = "", name = ""] = path.split("/");
      if (phone.unreadable.has(path)) return Promise.reject(new Error(`can't delete ${path}`));
      delete phone.folders[folder]?.[name];
      return Promise.resolve();
    },
  },
}));

beforeEach(() => {
  phone.folders = { WebKit: {} };
  phone.unreadable = new Set();
});

describe("the recordings on the phone", () => {
  it("are none before the first is saved, with no list to clear", async () => {
    expect(await countRecordings()).toBe(0);
    expect(await forgetPulled()).toBe(0);
  });

  it("are counted, and the ones a pull named are deleted with its list", async () => {
    phone.folders["scan-recordings"] = {
      [ONE]: "{}",
      [TWO]: "{}",
      "pulled.json": JSON.stringify([ONE, "x.json"]),
    };
    expect(await countRecordings()).toBe(2);
    expect(await forgetPulled()).toBe(1);
    expect(Object.keys(phone.folders["scan-recordings"])).toEqual([TWO]);
    expect(await forgetPulled()).toBe(0);
  });

  it("are never 'none' when the folder is there and can't be read", async () => {
    phone.folders["scan-recordings"] = { [ONE]: "{}" };
    phone.unreadable.add("scan-recordings");
    await expect(countRecordings()).rejects.toThrow(/can't list/);
    await expect(forgetPulled()).rejects.toThrow(/can't list/);
  });

  it("fail loudly on a list that can't be read or parsed, and on a recording that won't delete", async () => {
    phone.folders["scan-recordings"] = { [ONE]: "{}", "pulled.json": "[" };
    await expect(forgetPulled()).rejects.toThrow();
    phone.folders["scan-recordings"]["pulled.json"] = JSON.stringify([ONE]);
    phone.unreadable.add(`scan-recordings/${ONE}`);
    await expect(forgetPulled()).rejects.toThrow(/can't delete/);
    expect(Object.keys(phone.folders["scan-recordings"])).toContain("pulled.json");
  });
});

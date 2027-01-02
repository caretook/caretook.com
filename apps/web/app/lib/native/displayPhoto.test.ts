import type * as DisplayPhoto from "./displayPhoto";

import { readFileSync } from "node:fs";

import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

const plugin = vi.hoisted(() => ({
  available: vi.fn((): Promise<{ model: boolean; why?: string }> => Promise.resolve({ model: true })),
  hold: vi.fn((): Promise<{ ok: true } | { failed: string }> => Promise.resolve({ ok: true })),
  ask: vi.fn((): Promise<{ text: string } | { failed: string }> => Promise.resolve({ text: "cuff" })),
  drop: vi.fn(() => Promise.resolve()),
}));
// As Capacitor's proxy does, the plugin answers any property, `then` too, so resolving a promise to it hangs.
vi.mock("@capacitor/core", () => ({
  registerPlugin: () =>
    new Proxy(plugin, {
      get: (target, name: string) =>
        name in target ? target[name as keyof typeof target] : () => new Promise(() => undefined),
    }),
}));

let photo: typeof DisplayPhoto;
const onPhone = (platform: string) =>
  vi.stubGlobal("Capacitor", { isNativePlatform: () => true, getPlatform: () => platform });

beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv("BUILD_TARGET", "native");
  onPhone("ios");
  photo = await import("./displayPhoto");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("whether the phone's own model is here", () => {
  it("says yes only where the plugin does", async () => {
    expect(await photo.displayModelHere()).toBe(true);
    expect(await photo.displayModel()).toEqual({ model: true });
  });

  it("says no on the web and on Android, asking no plugin", async () => {
    vi.stubGlobal("Capacitor", undefined);
    expect(await photo.displayModel()).toEqual({ model: false, why: "none" });
    onPhone("android");
    expect(await photo.displayModelHere()).toBe(false);
    vi.stubEnv("BUILD_TARGET", "web");
    onPhone("ios");
    expect(await photo.displayModelHere()).toBe(false);
    expect(plugin.available).not.toHaveBeenCalled();
  });

  it("says no in an app without the plugin, and when it throws", async () => {
    plugin.available.mockRejectedValueOnce(new Error("not implemented"));
    expect(await photo.displayModel()).toEqual({ model: false, why: "none" });
  });

  it("tells an iOS too old from a phone that can't", async () => {
    plugin.available.mockResolvedValueOnce({ model: false, why: "system" });
    expect(await photo.displayModel()).toEqual({ model: false, why: "system" });
    plugin.available.mockResolvedValueOnce({ model: false, why: "phone" });
    expect(await photo.displayModel()).toEqual({ model: false, why: "phone" });
    // A reason this app doesn't know is a no all the same.
    plugin.available.mockResolvedValueOnce({ model: false, why: "something new" });
    expect(await photo.displayModel()).toEqual({ model: false, why: "phone" });
  });
});

describe("asking the held picture", () => {
  it("gives the answer's text, and null for a failure or a throw", async () => {
    expect(await photo.askPicture("kind")).toBe("cuff");
    expect(plugin.ask).toHaveBeenCalledWith({ what: "kind" });
    plugin.ask.mockResolvedValueOnce({ failed: "timeout" });
    expect(await photo.askPicture("list")).toBeNull();
    plugin.ask.mockRejectedValueOnce(new Error("gone"));
    expect(await photo.askPicture("list")).toBeNull();
  });

  it("says whether the picture was held, and never throws on letting it go", async () => {
    expect(await photo.holdPicture("AAAA")).toBe(true);
    expect(plugin.hold).toHaveBeenCalledWith({ picture: "AAAA" });
    plugin.hold.mockResolvedValueOnce({ failed: "photo" });
    expect(await photo.holdPicture("AAAA")).toBe(false);
    plugin.hold.mockRejectedValueOnce(new Error("gone"));
    expect(await photo.holdPicture("AAAA")).toBe(false);
    plugin.drop.mockRejectedValueOnce(new Error("gone"));
    await expect(photo.dropPicture()).resolves.toBeUndefined();
  });

  it("waits no longer than its limit for an answer that never comes, and asks no more of that picture", async () => {
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    plugin.ask.mockReturnValueOnce(new Promise(() => undefined));
    const asked = photo.askPicture("list");
    await vi.advanceTimersByTimeAsync(photo.ASK_MS);
    expect(await asked).toBeNull();
    expect(await photo.askPicture("list")).toBeNull();
    expect(plugin.ask).toHaveBeenCalledTimes(1);
    await photo.holdPicture("BBBB");
    expect(await photo.askPicture("kind")).toBe("cuff");
  });

  it("asks nothing on the web", async () => {
    vi.stubGlobal("Capacitor", undefined);
    expect(await photo.holdPicture("AAAA")).toBe(false);
    expect(await photo.askPicture("list")).toBeNull();
    await photo.dropPicture();
    expect(plugin.hold).not.toHaveBeenCalled();
    expect(plugin.ask).not.toHaveBeenCalled();
    expect(plugin.drop).not.toHaveBeenCalled();
  });
});

describe("the plugin's Swift", () => {
  const swift = readFileSync(new URL("../../../ios/App/App/DisplayPhoto.swift", import.meta.url), "utf8");
  // A Swift string written over several lines, as one.
  const said = (name: string) => {
    const [, written = ""] =
      new RegExp(`static let ${name} =([^]*?)\\n(?= {4}(?:static|///)|\\n)`).exec(swift) ?? [];
    return [...written.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]).join("");
  };

  // The words the model was proven with, frozen: a change here is a change to what was proven.
  it("asks the two questions, in the two roles, word for word", () => {
    expect(said("reader")).toBe(
      "You read the digits on the screen of a home health device from a photo of it.",
    );
    expect(said("looker")).toBe("You answer a question about a photo, briefly, from what the photo shows.");
    expect(said("plainList")).toBe(
      "List every number on the display in this photo, top to bottom, left to right. Write one number per " +
        "line, each exactly as its digits show it, with its decimal point where one shows, and nothing else. " +
        "If you cannot read a number, write a question mark on its line; never guess.",
    );
    expect(said("whichKind")).toBe(
      "Which kind of device is in this photo? Answer with exactly one of these and nothing else: " +
        "cuff, oximeter, thermometer, scale, glucose meter, bedside monitor, other, can't tell. " +
        "(cuff means a blood pressure monitor; oximeter a fingertip pulse oximeter.)",
    );
  });

  it("asks the model on the phone and no other, sends nothing, writes nothing and never logs", () => {
    expect(
      swift.match(/LanguageModelSession\(\s*model: [^,)]+/g)?.map((found) => found.replace(/\s+/g, " ")),
    ).toEqual(["LanguageModelSession( model: SystemLanguageModel.default"]);
    // Apple's own cloud is still off the phone.
    expect(swift).not.toMatch(/PrivateCloudCompute/);
    expect(swift).not.toMatch(/URLSession|http|\bprint\(|NSLog|os_log|Logger\(/);
    expect(swift).not.toMatch(
      /\.write\(|FileManager|UserDefaults|UIImageWriteToSavedPhotosAlbum|PHPhotoLibrary/,
    );
    // A failure says its kind, never the error's own words.
    expect(swift).not.toMatch(/localizedDescription|"\\\(error\)"|describing: error/);
  });

  it("compiles the model's code only under the build's flag, and is in every build's app", () => {
    const fenced = swift.slice(swift.indexOf("#if IMAGE_MODEL\n@available(iOS 27, *)"));
    expect(fenced.trimEnd().endsWith("#endif")).toBe(true);
    const open = swift.slice(0, swift.indexOf("#if IMAGE_MODEL\n@available(iOS 27, *)"));
    // Outside the fence the model is named only inside a fence of its own.
    expect(open.replace(/#if IMAGE_MODEL[\s\S]*?#e(lse|ndif)/g, "")).not.toMatch(/FoundationModels|Eyes\./);
    const host = readFileSync(new URL("../../../ios/App/App/CapacitorView.swift", import.meta.url), "utf8");
    expect(host).toMatch(/Dictation\(\)\)\n\s*bridge\?\.registerPluginInstance\(DisplayPhoto\(\)\)\n/);
  });
});

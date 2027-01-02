import type * as Capture from "./textCapture";
import type { CaptureFailure } from "./textCapture";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const plugin = vi.hoisted(() => ({
  loaded: 0,
  available: vi.fn(() => Promise.resolve({ camera: true, model: false })),
  start: vi.fn((): Promise<{ ok: true } | { failed: string }> => Promise.resolve({ ok: true })),
  stop: vi.fn(() => Promise.resolve()),
  settle: vi.fn((): Promise<{ on: boolean }> => Promise.resolve({ on: false })),
  sortText: vi.fn(() => new Promise<never>(() => undefined)),
  photo: vi.fn((): Promise<Record<string, unknown>> => Promise.resolve({ failed: "none" })),
  buzz: vi.fn((_options?: object) => Promise.resolve()),
  readPdf: vi.fn((_asked: object): Promise<object> => Promise.resolve({ failed: "unreadable" })),
  stopPdf: vi.fn(() => Promise.resolve()),
  listeners: new Map<string, Set<(data: unknown) => void>>(),
}));
// As Capacitor's proxy does, the plugin answers any property, `then` too, so resolving a promise to it hangs.
vi.mock("@capacitor/core", () => ({
  registerPlugin: () => {
    plugin.loaded++;
    const own = {
      available: plugin.available,
      start: plugin.start,
      stop: plugin.stop,
      settle: plugin.settle,
      sortText: plugin.sortText,
      photo: plugin.photo,
      readPdf: plugin.readPdf,
      stopPdf: plugin.stopPdf,
      buzz: plugin.buzz,
      addListener: (event: string, fn: (data: unknown) => void) => {
        const set = plugin.listeners.get(event) ?? new Set();
        plugin.listeners.set(event, set.add(fn));
        return Promise.resolve({ remove: () => Promise.resolve(void set.delete(fn)) });
      },
    };
    return new Proxy(own, {
      get: (target, name: string) =>
        name in target ? target[name as keyof typeof target] : () => new Promise(() => undefined),
    });
  },
}));

const emit = (event: string, data: unknown) => plugin.listeners.get(event)?.forEach((fn) => fn(data));
const listening = () => [...plugin.listeners.values()].reduce((n, set) => n + set.size, 0);

let capture: typeof Capture;
const WINDOW = { x: 0, y: 0, width: 390, height: 400 };
const begin = () => {
  const onText = vi.fn();
  const onEnded = vi.fn<(why: CaptureFailure) => void>();
  return { onText, onEnded, started: capture.startCapture({ window: WINDOW, onText, onEnded }) };
};

beforeEach(async () => {
  vi.resetModules();
  plugin.loaded = 0;
  plugin.listeners.clear();
  vi.stubEnv("BUILD_TARGET", "native");
  vi.stubGlobal("Capacitor", { isNativePlatform: () => true, getPlatform: () => "ios" });
  capture = await import("./textCapture");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe("text capture", () => {
  // The user, 2026-12-24: "we should assume an EN user is reading EN. For now, We are U.S focused, so we should
  // assume an ES speaker is multilingual".
  it("asks the reader for the setting's languages: English alone, or English and Spanish", async () => {
    expect(capture.languagesFor("en")).toEqual(["en"]);
    expect(capture.languagesFor(undefined)).toEqual(["en"]);
    expect(capture.languagesFor("es")).toEqual(["en", "es"]);
    expect(capture.languagesFor("es-MX")).toEqual(["en", "es"]);
    for (const [setting, languages] of [
      ["en", ["en"]],
      ["es", ["en", "es"]],
    ] as const) {
      vi.stubGlobal("document", { documentElement: { lang: setting } });
      await begin().started;
      expect(plugin.start).toHaveBeenLastCalledWith({
        window: WINDOW,
        fast: false,
        languages,
      });
      await capture.stopCapture();
    }
  });

  it("settles a light chosen or not before a scan, and never keeps one waiting where the phone can't", async () => {
    for (const [light, told] of [
      [false, { light: false }],
      [true, { light: true }],
      [{ below: 3 }, { light: true, darkBelow: 3 }],
    ] as const) {
      plugin.settle.mockResolvedValueOnce({ on: light !== false });
      expect(await capture.settleLight(light)).toBe(light !== false);
      expect(plugin.settle).toHaveBeenLastCalledWith(told);
    }
    const said = vi.spyOn(console, "warn").mockImplementation(() => {});
    plugin.settle.mockRejectedValueOnce(new Error("not implemented"));
    expect(await capture.settleLight({ below: 3 })).toBeNull();
    said.mockRestore();
  });

  it("loads nothing on the web, and says it can't", async () => {
    vi.unstubAllGlobals();
    vi.stubEnv("BUILD_TARGET", "web");
    expect(await capture.canCapture()).toBe(false);
    expect(await begin().started).toEqual({ failed: "unsupported" });
    expect(await capture.readPicture(new Blob(["x"]))).toEqual({ failed: true });
    expect(plugin.loaded).toBe(0);
  });

  it("answers why it didn't start, an unknown reason as failed, and listens to nothing after", async () => {
    for (const [said, kind] of [
      ["cameraDenied", "cameraDenied"],
      ["unsupported", "unsupported"],
      ["NSError 12: some text", "failed"],
    ] as const) {
      plugin.start.mockResolvedValueOnce({ failed: said });
      expect(await begin().started).toEqual({ failed: kind });
      expect(listening()).toBe(0);
    }
  });

  it("hands on what is seen until it ends by itself, then says why once", async () => {
    const { onText, onEnded, started } = begin();
    expect(await started).toEqual({ ok: true });
    const seen = { lines: [{ text: "QTY: 30" }], barcodes: [] };
    emit("text", seen);
    expect(onText).toHaveBeenCalledExactlyOnceWith(seen);
    emit("ended", { why: "left" });
    expect(onEnded).toHaveBeenCalledExactlyOnceWith("left");
    expect(listening()).toBe(0);
  });

  it("passes on which reader read, and how sure it was of a line with what else it weighed", async () => {
    const reader = {
      system: "27.1",
      phone: "iPhone17,1",
      level: "accurate",
      frame: { width: 390, height: 400 },
    };
    plugin.start.mockResolvedValueOnce({ ok: true, reader } as { ok: true });
    const { onText, started } = begin();
    expect(await started).toEqual({ ok: true, reader });
    const line = { text: "QTY: 30", confidence: 0.5, others: [{ text: "QTY: 80", confidence: 0.3 }] };
    emit("text", { lines: [line], barcodes: [] });
    expect(onText).toHaveBeenCalledExactlyOnceWith({ lines: [line], barcodes: [] });
    await capture.stopCapture();
  });

  it("takes the scanner's still; none is silent, a capture the camera refused is said by its kind alone", async () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(await capture.takeStill()).toBeNull();
    expect(warned).not.toHaveBeenCalled();
    // No still on this phone at all: silent, and the phone's own camera is the way.
    plugin.photo.mockResolvedValueOnce({ failed: "none" });
    expect(await capture.takeStill()).toBeNull();
    expect(warned).not.toHaveBeenCalled();
    // One that failed: the next may come, so the page is told to try again, by the kind alone.
    plugin.photo.mockResolvedValueOnce({ failed: "the lens said MADE-UP WORDS", times: { scanner: 700 } });
    expect(await capture.takeStill()).toBe("again");
    expect(warned.mock.calls).toEqual([["The camera gave no still", "failed"]]);
    // One nobody tapped for, the camera not at rest yet: nothing failed.
    plugin.photo.mockResolvedValueOnce({ failed: "unsettled" });
    expect(await capture.takeStill({ settled: true })).toBe("unsettled");
    expect(warned).toHaveBeenCalledTimes(1);
    plugin.photo.mockResolvedValueOnce({ data: btoa("abc"), width: 4000, height: 3000, by: "own" });
    const still = await capture.takeStill();
    if (!still || typeof still === "string") throw new Error("no still");
    expect([still.picture.size, still.picture.type, still.pixels]).toEqual([3, "image/jpeg", 12_000_000]);
    warned.mockRestore();
  });

  it("the shutter 20 times each way: a still that comes, one refused, one never answered (B-4037)", async () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.useFakeTimers();
    try {
      for (let tap = 0; tap < 20; tap += 1) {
        plugin.photo.mockResolvedValueOnce({ data: btoa("abc"), width: 4000, height: 3000 });
        const came = await capture.takeStill();
        expect(came && typeof came !== "string" && came.pixels).toBe(12_000_000);
        plugin.photo.mockRejectedValueOnce(new Error("made up"));
        expect(await capture.takeStill()).toBeNull();
        // A camera that says nothing: the page has its answer at the limit, and not a moment before.
        let late: (still: { data: string; width: number; height: number }) => void = () => undefined;
        plugin.photo.mockReturnValueOnce(new Promise((resolve) => (late = resolve)));
        let answered: unknown = "waiting";
        const asked = capture.takeStill().then((still) => (answered = still));
        await vi.advanceTimersByTimeAsync(capture.STILL_LIMIT_MS - 1);
        expect(answered).toBe("waiting");
        await vi.advanceTimersByTimeAsync(1);
        expect(await asked).toBe("again");
        // The still that comes after all is nobody's: nothing throws, and the next tap is its own.
        late({ data: btoa("late"), width: 4000, height: 3000 });
      }
      expect(vi.getTimerCount()).toBe(0);
      expect(warned.mock.calls.filter(([, kind]) => kind === "timeout")).toHaveLength(20);
    } finally {
      vi.useRealTimers();
      warned.mockRestore();
    }
  });

  it("leaves nothing running when stopped before the start has finished", async () => {
    let finish: (answer: { ok: true }) => void = () => undefined;
    plugin.start.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const { onText, onEnded, started } = begin();
    await vi.waitFor(() => expect(plugin.start).toHaveBeenCalled());
    await capture.stopCapture();
    expect(plugin.stop).toHaveBeenCalled();
    finish({ ok: true });
    expect(await started).toEqual({ failed: "stopped" });
    emit("text", { lines: [], barcodes: [] });
    emit("ended", { why: "left" });
    expect(onText).not.toHaveBeenCalled();
    expect(onEnded).not.toHaveBeenCalled();
    expect(listening()).toBe(0);
  });

  it("tells the phone which of a PDF's pages are pictures, and says that pages were drawn", async () => {
    // Node has no reader of a file's bytes.
    vi.stubGlobal(
      "FileReader",
      class {
        result = "data:,eA==";
        onload = () => undefined;
        readAsDataURL = () => this.onload();
      },
    );
    const seen = { lines: [], barcodes: [], pages: 2, pagesRead: 2, drawn: true };
    plugin.readPdf.mockResolvedValueOnce(seen);
    expect(await capture.readPdf(new Blob(["x"]), false, [1])).toEqual({ text: seen });
    expect(plugin.readPdf).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ pictures: [1] }));
  });

  it.each([{ lines: [], barcodes: [], pages: 34, pagesRead: 3 }, { failed: "unreadable" }])(
    "says a PDF's further pages as they start, stops when told, and listens no longer: %j",
    async (answer) => {
      vi.stubGlobal(
        "FileReader",
        class {
          result = "data:,eA==";
          onload = () => undefined;
          readAsDataURL = () => this.onload();
        },
      );
      let done: (with_: object) => void = () => undefined;
      plugin.readPdf.mockReturnValueOnce(new Promise((resolve) => (done = resolve)));
      const onPage = vi.fn();
      const stop = new AbortController();
      const reading = capture.readPdf(new Blob(["x"]), false, [], {
        from: 20,
        to: 34,
        onPage,
        enough: stop.signal,
      });
      await vi.waitFor(() => expect(plugin.readPdf).toHaveBeenCalledOnce());
      expect(plugin.readPdf).toHaveBeenCalledWith(expect.objectContaining({ from: 20, to: 34 }));
      emit("page", { page: 21 });
      expect(onPage).toHaveBeenCalledExactlyOnceWith(21);
      expect(plugin.stopPdf).not.toHaveBeenCalled();
      stop.abort();
      expect(plugin.stopPdf).toHaveBeenCalledOnce();
      done(answer);
      expect(await reading).toEqual("failed" in answer ? { failed: true } : { text: answer });
      expect(listening()).toBe(0);
    },
  );

  it("gives up on a model that never answers", async () => {
    vi.useFakeTimers();
    const sorted = capture.sortText([{ key: "name", hint: "" }], "text");
    await vi.advanceTimersByTimeAsync(capture.SORT_LIMIT_MS);
    expect(await sorted).toEqual({ failed: "timeout" });
  });
});

it("a buzz says its kind when it is the light one; outside the apps none is asked", async () => {
  plugin.buzz.mockClear();
  await capture.buzz();
  await capture.buzz("light");
  expect(plugin.buzz.mock.calls).toEqual([[undefined], [{ kind: "light" }]]);
  vi.stubGlobal("Capacitor", undefined);
  await capture.buzz();
  await capture.buzz("light");
  expect(plugin.buzz).toHaveBeenCalledTimes(2);
});

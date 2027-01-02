import type * as Dictation from "./dictation";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const plugin = vi.hoisted(() => ({
  loaded: 0,
  has: true,
  available: vi.fn(() => Promise.resolve({ able: true })),
  start: vi.fn((_: { take: string; names: string[] }) =>
    Promise.resolve<{ spare?: string } | undefined>(undefined),
  ),
  stop: vi.fn((_: { take: string }) => Promise.resolve({ text: "Gave metformin at 8", floor: -44 })),
  cancel: vi.fn((_: { take: string }) => Promise.resolve()),
  listeners: new Map<string, Set<(data: unknown) => void>>(),
}));
// As Capacitor's proxy does, the plugin answers any property, `then` too, so resolving a promise to it hangs.
// An app with no such plugin rejects every call.
vi.mock("@capacitor/core", () => ({
  registerPlugin: () => {
    plugin.loaded++;
    const own = {
      available: plugin.available,
      start: plugin.start,
      stop: plugin.stop,
      cancel: plugin.cancel,
      addListener: (event: string, fn: (data: unknown) => void) => {
        const set = plugin.listeners.get(event) ?? new Set();
        plugin.listeners.set(event, set.add(fn));
        return Promise.resolve({ remove: () => Promise.resolve(void set.delete(fn)) });
      },
    };
    return new Proxy(own, {
      get: (target, name: string) =>
        !plugin.has
          ? () => Promise.reject(Object.assign(new Error("not implemented"), { code: "UNIMPLEMENTED" }))
          : name in target
            ? target[name as keyof typeof target]
            : () => new Promise(() => undefined),
    });
  },
}));

/** The id the page gave its latest take. */
const id = () => plugin.start.mock.lastCall![0].take;
/** An event from the phone, of the latest take unless it says another. */
const emit = (event: string, data: object, take = id()) =>
  plugin.listeners.get(event)?.forEach((fn) => fn({ take, ...data }));
const listening = () => [...plugin.listeners.values()].reduce((n, set) => n + set.size, 0);
/** What the phone rejects with: a kind as the error's code. */
const refusal = (kind: string) => Object.assign(new Error("The phone said no"), { code: kind });

let dictation: typeof Dictation;
const NAMES = ["Metformin", "Dr. Sandra Lee"];
const begin = async () => {
  const onPreview = vi.fn<(text: string) => void>();
  const onEnded = vi.fn();
  const take = await dictation.listen({ language: "es", names: NAMES, onPreview, onEnded });
  if ("failed" in take) throw new Error(`didn't start: ${take.failed}`);
  return { onPreview, onEnded, take };
};
const onPhone = (platform: string) =>
  vi.stubGlobal("Capacitor", { isNativePlatform: () => true, getPlatform: () => platform });

beforeEach(async () => {
  vi.resetModules();
  plugin.loaded = 0;
  plugin.has = true;
  plugin.listeners.clear();
  vi.stubEnv("BUILD_TARGET", "native");
  onPhone("ios");
  dictation = await import("./dictation");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("dictation", () => {
  it("loads nothing on the web, and says it can't", async () => {
    vi.unstubAllGlobals();
    vi.stubEnv("BUILD_TARGET", "web");
    expect(await dictation.canListen("en")).toBe(false);
    expect(
      await dictation.listen({ language: "en", names: NAMES, onPreview: vi.fn(), onEnded: vi.fn() }),
    ).toEqual({
      failed: "unsupported",
    });
    expect(plugin.loaded).toBe(0);
  });

  it("can on either phone where its plugin says so; not where it says it can't, nor in an app with no listener", async () => {
    for (const platform of ["ios", "android"]) {
      onPhone(platform);
      plugin.has = true;
      expect(await dictation.canListen("en")).toBe(true);
      plugin.available.mockResolvedValueOnce({ able: false });
      expect(await dictation.canListen("en")).toBe(false);
      plugin.has = false;
      expect(await dictation.canListen("en")).toBe(false);
    }
  });

  it("asks either phone about the language itself", async () => {
    for (const platform of ["ios", "android"]) {
      onPhone(platform);
      plugin.available.mockClear();
      expect(await dictation.canListen("es")).toBe(true);
      expect(plugin.available).toHaveBeenCalledExactlyOnceWith({ language: "es" });
    }
  });

  it("gives the language and the names, shows the words so far, and answers the take's own words on stop", async () => {
    const { onPreview, onEnded, take } = await begin();
    expect(plugin.start).toHaveBeenCalledExactlyOnceWith({ take: id(), names: NAMES, language: "es" });
    emit("preview", { text: "Gave met" });
    expect(onPreview).toHaveBeenCalledExactlyOnceWith("Gave met");
    expect(await take.stop()).toEqual({ text: "Gave metformin at 8", floor: -44 });
    expect(plugin.stop).toHaveBeenCalledExactlyOnceWith({ take: id() });
    expect(listening()).toBe(0);
    emit("preview", { text: "late" });
    emit("ended", { why: "left" });
    expect(onPreview).toHaveBeenCalledOnce();
    expect(onEnded).not.toHaveBeenCalled();
  });

  it("listens in the spare region as in any, and leaves a trace of it", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    plugin.start.mockResolvedValueOnce({ spare: "en-US" });
    const { take } = await begin();
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.any(String), "en-US");
    expect(plugin.cancel).not.toHaveBeenCalled();
    expect(await take.stop()).toEqual({ text: "Gave metformin at 8", floor: -44 });
    warn.mockRestore();
  });

  it("answers why it didn't start, an unknown reason as failed, and listens to nothing after", async () => {
    for (const [said, kind] of [
      ["denied", "denied"],
      ["unready", "unready"],
      ["NSError 12", "failed"],
    ] as const) {
      plugin.start.mockRejectedValueOnce(refusal(said));
      expect(
        await dictation.listen({ language: "en", names: NAMES, onPreview: vi.fn(), onEnded: vi.fn() }),
      ).toEqual({
        failed: kind,
      });
      expect(listening()).toBe(0);
    }
  });

  it("a hearing that fails or gives no words is a failure", async () => {
    plugin.stop.mockRejectedValueOnce(refusal("failed"));
    expect(await (await begin()).take.stop()).toEqual({ failed: "failed" });
    plugin.stop.mockResolvedValueOnce({ text: "  ", floor: -40 });
    expect(await (await begin()).take.stop()).toEqual({ failed: "failed" });
  });

  it("a cancelled take is ended on the phone and listens to nothing", async () => {
    const { onPreview, take } = await begin();
    await take.cancel();
    expect(plugin.cancel).toHaveBeenCalledExactlyOnceWith({ take: id() });
    expect(listening()).toBe(0);
    emit("preview", { text: "late" });
    expect(onPreview).not.toHaveBeenCalled();
    expect(await take.stop()).toEqual({ failed: "failed" });
    expect(plugin.stop).not.toHaveBeenCalled();
  });

  it("a start given up while the phone gets ready answers at once, and the phone is told", async () => {
    let ready = () => {};
    plugin.start.mockImplementationOnce(() => new Promise((resolve) => (ready = () => resolve(undefined))));
    const giveUp = new AbortController();
    const onPreview = vi.fn<(text: string) => void>();
    const starting = dictation.listen({
      language: "en",
      names: NAMES,
      onPreview,
      onEnded: vi.fn(),
      signal: giveUp.signal,
    });
    await vi.waitFor(() => expect(plugin.start).toHaveBeenCalledTimes(1));
    giveUp.abort();
    expect(await starting).toEqual({ failed: "failed" });
    expect(plugin.cancel).toHaveBeenCalledExactlyOnceWith({ take: id() });
    expect(listening()).toBe(0);
    // Given up before it began, the phone is never asked.
    expect(
      await dictation.listen({
        language: "en",
        names: NAMES,
        onPreview,
        onEnded: vi.fn(),
        signal: giveUp.signal,
      }),
    ).toEqual({
      failed: "failed",
    });
    expect(plugin.start).toHaveBeenCalledTimes(1);
    // The phone's late answer changes nothing.
    ready();
    emit("preview", { text: "late" });
    expect(onPreview).not.toHaveBeenCalled();
  });

  it("a given-up start's late rejection is silent when the giving up caused it; another leaves a trace", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    for (const [kind, traces] of [
      ["failed", 0],
      ["unready", 1],
    ] as const) {
      let refuse = (_: Error) => {};
      plugin.start.mockImplementationOnce(() => new Promise<undefined>((_, reject) => (refuse = reject)));
      const giveUp = new AbortController();
      const signal = giveUp.signal;
      const starting = dictation.listen({
        language: "en",
        names: NAMES,
        onPreview: vi.fn(),
        onEnded: vi.fn(),
        signal,
      });
      await vi.waitFor(() => expect(plugin.start).toHaveBeenCalled());
      giveUp.abort();
      expect(await starting).toEqual({ failed: "failed" });
      refuse(refusal(kind));
      await new Promise((resolve) => setTimeout(resolve));
      expect(warn).toHaveBeenCalledTimes(traces);
      plugin.start.mockClear();
    }
    warn.mockRestore();
  });

  it("an app with no listener is silent; another fault asking the phone leaves a trace", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    plugin.has = false;
    expect(await dictation.canListen("en")).toBe(false);
    expect(warn).not.toHaveBeenCalled();
    plugin.has = true;
    plugin.available.mockRejectedValueOnce(new Error("broken"));
    expect(await dictation.canListen("en")).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("hands on a take the phone ended: its words at the limit, nothing when the app was left", async () => {
    const limit = await begin();
    emit("ended", { text: "Gave metformin", floor: -41 });
    expect(limit.onEnded).toHaveBeenCalledExactlyOnceWith({ text: "Gave metformin", floor: -41 });
    expect(listening()).toBe(0);

    const left = await begin();
    emit("ended", { why: "left" });
    expect(left.onEnded).toHaveBeenCalledExactlyOnceWith({ failed: "left" });
    expect(listening()).toBe(0);
  });

  it("drops an earlier take's late events: they neither fill nor end the present take", async () => {
    const first = await begin();
    const earlier = id();
    await first.take.cancel();
    const second = await begin();
    expect(id()).not.toBe(earlier);
    emit("preview", { text: "old words" }, earlier);
    emit("ended", { text: "old words", floor: -40 }, earlier);
    expect(second.onPreview).not.toHaveBeenCalled();
    expect(second.onEnded).not.toHaveBeenCalled();
    // The present take still listens, and still ends by its own stop.
    expect(listening()).toBe(2);
    emit("preview", { text: "Gave" });
    expect(second.onPreview).toHaveBeenCalledExactlyOnceWith("Gave");
    expect(await second.take.stop()).toEqual({ text: "Gave metformin at 8", floor: -44 });
    expect(plugin.stop).toHaveBeenCalledExactlyOnceWith({ take: id() });
  });
});

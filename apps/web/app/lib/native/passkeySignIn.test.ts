import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

// The auth server's redeem, Apple's sign-in window and the system browser, mocked.
const mocks = vi.hoisted(() => ({
  redeem: vi.fn(
    (
      _path: string,
      _options: {
        body: { code: string; verifier: string };
        headers?: Record<string, string>;
        signal?: AbortSignal;
      },
    ) => Promise.resolve({ error: null as { status: number } | null }),
  ),
  start: vi.fn((_options: { url: string }): Promise<{ url: string } | { cancelled: true }> =>
    Promise.resolve({ cancelled: true }),
  ),
  available: vi.fn(() => Promise.resolve({ available: true })),
  opened: [] as string[],
}));
vi.mock("../auth/auth-client", () => ({ authClient: { $fetch: mocks.redeem } }));
// As Capacitor's proxy does, the plugin answers any property, `then` too, so resolving a promise to it hangs.
vi.mock("@capacitor/core", () => ({
  registerPlugin: () =>
    new Proxy(
      { start: mocks.start, available: mocks.available },
      {
        get: (target, name: string) =>
          name in target ? target[name as keyof typeof target] : () => new Promise(() => undefined),
      },
    ),
}));
vi.mock("@capacitor/browser", () => ({
  Browser: { open: ({ url }: { url: string }) => Promise.resolve(void mocks.opened.push(url)) },
}));

import { sha256 } from "@caretook/auth/pkce";
import { SIGN_IN_ANSWER_MS } from "../auth/signInLimit";
import {
  dropPasskeySignIn,
  finishPasskeySignIn,
  passkeySignInAvailable,
  startPasskeySignIn,
} from "./passkeySignIn";

const API = "https://caretook.example";
const RETURN = `${API}/native/return?code=fictional-code`;

const asPhone = (platform: "ios" | "android") => {
  vi.stubEnv("BUILD_TARGET", "native");
  vi.stubGlobal("Capacitor", { isNativePlatform: () => true, getPlatform: () => platform });
};

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  });
  mocks.opened.length = 0;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("passkey sign-in on an iPhone", () => {
  it("opens our page in Apple's window and redeems its answer with this challenge's verifier", async () => {
    asPhone("ios");
    mocks.start.mockResolvedValueOnce({ url: RETURN });
    await expect(startPasskeySignIn("/app/groups/g1", API)).resolves.toEqual({
      ok: true,
      redirectTo: "/app/groups/g1",
    });
    const page = new URL(mocks.start.mock.calls[0]![0].url);
    expect(`${page.origin}${page.pathname}`).toBe(`${API}/native/passkey`);
    const { code, verifier } = mocks.redeem.mock.calls[0]![1].body;
    expect(code).toBe("fictional-code");
    expect(await sha256(verifier)).toBe(page.searchParams.get("challenge"));
    expect(mocks.opened).toEqual([]);
  });

  // The sign-in page names nobody; the ask after another sign-in names who is signed in.
  it("names whose passkey it asked for with the code, and nobody's when it asked no one's", async () => {
    asPhone("ios");
    mocks.start.mockResolvedValueOnce({ url: RETURN });
    await startPasskeySignIn("/app", API, { userId: "u-1" });
    expect(mocks.redeem.mock.calls[0]![1].headers).toEqual({ "x-caretook-user": "u-1" });
    mocks.start.mockResolvedValueOnce({ url: RETURN });
    await startPasskeySignIn("/app", API);
    expect(mocks.redeem.mock.calls[1]![1]).not.toHaveProperty("headers");
  });

  it("signs nobody in when the window is closed, and nothing waits for a way back after", async () => {
    asPhone("ios");
    await expect(startPasskeySignIn("/app", API)).resolves.toBe("cancelled");
    await expect(finishPasskeySignIn(new URL(RETURN), API)).resolves.toEqual({ ok: false, refused: true });
    expect(mocks.redeem).not.toHaveBeenCalled();
  });

  it("a second start, which closes the first's window, still signs in", async () => {
    asPhone("ios");
    let close = (_answer: { cancelled: true }) => undefined as void;
    mocks.start.mockImplementationOnce(() => new Promise((resolve) => (close = resolve)));
    const first = startPasskeySignIn("/app", API);
    await vi.waitFor(() => expect(mocks.start).toHaveBeenCalledOnce());
    let finish = (_answer: { url: string }) => undefined as void;
    mocks.start.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    const second = startPasskeySignIn("/app/groups/g1", API);
    await vi.waitFor(() => expect(mocks.start).toHaveBeenCalledTimes(2));
    close({ cancelled: true });
    await expect(first).resolves.toBe("cancelled");
    finish({ url: RETURN });
    await expect(second).resolves.toEqual({ ok: true, redirectTo: "/app/groups/g1" });
  });

  it("is refused when the server never answers the code, which is called off", async () => {
    asPhone("ios");
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    mocks.start.mockResolvedValueOnce({ url: RETURN });
    mocks.redeem.mockReturnValueOnce(new Promise(() => undefined));
    const finished = startPasskeySignIn("/app", API);
    await vi.waitFor(() => expect(mocks.redeem).toHaveBeenCalledOnce());
    await vi.advanceTimersByTimeAsync(SIGN_IN_ANSWER_MS);
    await expect(finished).resolves.toEqual({ ok: false, refused: true });
    expect(mocks.redeem.mock.calls[0]![1].signal?.aborted).toBe(true);
  });

  it("is refused when the window fails or the server refuses the code", async () => {
    asPhone("ios");
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.start.mockRejectedValueOnce(new Error("The sign-in window failed"));
    await expect(startPasskeySignIn("/app", API)).resolves.toEqual({ ok: false, refused: true });
    expect(logged).toHaveBeenCalledOnce();
    mocks.start.mockResolvedValueOnce({ url: RETURN });
    mocks.redeem.mockResolvedValueOnce({ error: { status: 400 } });
    await expect(startPasskeySignIn("/app", API)).resolves.toEqual({ ok: false, refused: true });
  });

  it("isn't offered without Apple's https way back, or when the phone can't say", async () => {
    asPhone("ios");
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(passkeySignInAvailable()).resolves.toBe(true);
    mocks.available.mockResolvedValueOnce({ available: false });
    await expect(passkeySignInAvailable()).resolves.toBe(false);
    mocks.available.mockRejectedValueOnce(new Error("not implemented on ios"));
    await expect(passkeySignInAvailable()).resolves.toBe(false);
  });
});

describe("passkey sign-in on an Android phone", () => {
  it("leaves for the system browser, and the link that opens the app finishes it once", async () => {
    asPhone("android");
    await expect(passkeySignInAvailable()).resolves.toBe(true);
    await expect(startPasskeySignIn("/app", API)).resolves.toBe("left");
    expect(mocks.opened).toHaveLength(1);
    const back = new URL("com.caretook.app://native/return?code=fictional-code");
    await expect(finishPasskeySignIn(back, API)).resolves.toEqual({ ok: true, redirectTo: "/app" });
    await expect(finishPasskeySignIn(back, API)).resolves.toEqual({ ok: false, refused: true });
    expect(mocks.redeem).toHaveBeenCalledOnce();
  });

  it("ends a redeem on its way once the person went on, and says nothing of it", async () => {
    asPhone("android");
    await startPasskeySignIn("/app", API, { userId: "u-1" });
    mocks.redeem.mockImplementationOnce(
      (_path, { signal }) =>
        new Promise((_resolve, reject) =>
          signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))),
        ),
    );
    const back = finishPasskeySignIn(new URL("com.caretook.app://native/return?code=fictional-code"), API);
    await vi.waitFor(() => expect(mocks.redeem).toHaveBeenCalledOnce());
    dropPasskeySignIn();
    await expect(back).resolves.toEqual({ ok: false, refused: false });
  });

  it("a second way back ends the first, still being redeemed", async () => {
    asPhone("android");
    const signals: (AbortSignal | undefined)[] = [];
    mocks.redeem.mockImplementationOnce((_path, { signal }) => {
      signals.push(signal);
      return new Promise((_resolve, reject) =>
        signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))),
      );
    });
    await startPasskeySignIn("/app", API, { userId: "u-1" });
    const first = finishPasskeySignIn(new URL("com.caretook.app://native/return?code=fictional-1"), API);
    await vi.waitFor(() => expect(signals).toHaveLength(1));
    await startPasskeySignIn("/app", API, { userId: "u-1" });
    const second = finishPasskeySignIn(new URL("com.caretook.app://native/return?code=fictional-2"), API);
    await expect(first).resolves.toEqual({ ok: false, refused: false });
    await expect(second).resolves.toEqual({ ok: true, redirectTo: "/app" });
  });

  it("signs nobody in once the person went on another way", async () => {
    asPhone("android");
    await expect(startPasskeySignIn("/app", API, { userId: "u-1" })).resolves.toBe("left");
    dropPasskeySignIn();
    const back = new URL("com.caretook.app://native/return?code=fictional-code");
    await expect(finishPasskeySignIn(back, API)).resolves.toEqual({ ok: false, refused: true });
    expect(mocks.redeem).not.toHaveBeenCalled();
  });
});

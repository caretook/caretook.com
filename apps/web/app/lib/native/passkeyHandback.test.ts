import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  handbackCodeOf,
  handbackPageUrl,
  handbackRefused,
  handbackReturnUrl,
  HANDBACK_REFUSED,
  HANDBACK_WAIT_MS,
  isAndroid,
  keepStarted,
  makeVerifier,
  takeStarted,
} from "./passkeyHandback";

/** A storage of its own per test. */
const memory = (): Storage => {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (i) => [...items.keys()][i] ?? null,
    removeItem: (key) => void items.delete(key),
    setItem: (key, value) => void items.set(key, value),
  };
};

describe("the passkey handback's links", () => {
  const API = "https://caretook.example";

  it.each([
    ["Android", "https://caretook.example", true, "intent:"],
    ["Android on a dev server", "http://localhost:5173", true, "intent:"],
    ["an iPhone", "https://caretook.example", false, "https:"],
    ["an iPhone on a dev server", "http://localhost:5173", false, "com.caretook.app:"],
  ])("sends %s back to our app only", (_name, origin, android, protocol) => {
    expect(new URL(handbackReturnUrl("c0de/+=", { origin, android })).protocol).toBe(protocol);
  });

  it("names our package and scheme to Android, and carries the code where the app reads it", () => {
    const [link, extras] = handbackReturnUrl("c0de/+=", { origin: API, android: true }).split("#Intent;");
    expect(extras!.split(";")).toEqual(["scheme=com.caretook.app", "package=com.caretook.app", "end"]);
    // What Android opens the app with: the link in the intent's scheme.
    expect(handbackCodeOf(new URL(link!.replace(/^intent:/, "com.caretook.app:")), API)).toBe("c0de/+=");
    for (const origin of [API, "http://localhost:5173"])
      expect(handbackCodeOf(new URL(handbackReturnUrl("c0de/+=", { origin, android: false })), API)).toBe(
        "c0de/+=",
      );
  });

  it("reads a code only from our own origin's way back or our scheme's", () => {
    for (const other of [
      "https://elsewhere.example/native/return?code=x",
      "http://caretook.example/native/return?code=x",
      "https://caretook.example/native/elsewhere?code=x",
      "https://caretook.example/native/return",
      "com.caretook.app://native/elsewhere?code=x",
      "com.caretook.app://native/return",
      "other.app://native/return?code=x",
    ])
      expect(handbackCodeOf(new URL(other), API), other).toBeNull();
  });

  it("knows an Android browser", () => {
    expect(isAndroid("Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 Chrome/143.0")).toBe(true);
    expect(isAndroid("Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15")).toBe(
      false,
    );
  });

  it("opens the page on the web origin with the challenge", () => {
    expect(handbackPageUrl("https://caretook.com", "abc")).toBe(
      "https://caretook.com/native/passkey?challenge=abc",
    );
  });

  it("tells the sign-in page only of a refusal", () => {
    expect(handbackRefused(HANDBACK_REFUSED)).toBe(true);
    for (const state of [null, undefined, "refused", { passkeyHandback: "ok" }])
      expect(handbackRefused(state)).toBe(false);
  });
});

describe("the verifier", () => {
  it("is fresh each time, and its challenge is its SHA-256 in base64url (PKCE's S256)", async () => {
    const one = await makeVerifier();
    const two = await makeVerifier();
    expect(one.verifier).not.toBe(two.verifier);
    expect(one.verifier).toMatch(/^[A-Za-z0-9_-]{64}$/);
    expect(one.challenge).toBe(createHash("sha256").update(one.verifier).digest("base64url"));
  });
});

describe("the started handback", () => {
  it("is taken once, so a second return link finds nothing", () => {
    const storage = memory();
    keepStarted({ verifier: "v", redirectTo: "/app", at: 1_000 }, storage);
    expect(takeStarted(2_000, storage)).toEqual({ verifier: "v", redirectTo: "/app", at: 1_000 });
    expect(takeStarted(2_000, storage)).toBeNull();
  });

  it("is gone once too old, and when it can't be read", () => {
    const storage = memory();
    keepStarted({ verifier: "v", redirectTo: "/app", at: 1_000 }, storage);
    expect(takeStarted(1_000 + HANDBACK_WAIT_MS + 1, storage)).toBeNull();
    storage.setItem("caretook:passkey-handback", "{not json");
    expect(takeStarted(1_000, storage)).toBeNull();
    storage.setItem("caretook:passkey-handback", JSON.stringify({ verifier: 1, redirectTo: "/app", at: 1 }));
    expect(takeStarted(1, storage)).toBeNull();
  });
});

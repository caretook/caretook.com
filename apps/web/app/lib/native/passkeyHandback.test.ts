import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  handbackCodeOf,
  handbackPageUrl,
  handbackRefused,
  handbackReturnUrl,
  HANDBACK_REFUSED,
  HANDBACK_WAIT_MS,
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
  it("sends the code back over the app's scheme, and reads only that link's code", () => {
    const back = new URL(handbackReturnUrl("c0de/+="));
    expect(back.protocol).toBe("com.caretook.app:");
    expect(handbackCodeOf(back)).toBe("c0de/+=");
    for (const other of [
      "https://caretook.com/native/return?code=x",
      "com.caretook.app://native/elsewhere?code=x",
      "com.caretook.app://native/return",
      "other.app://native/return?code=x",
    ])
      expect(handbackCodeOf(new URL(other)), other).toBeNull();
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

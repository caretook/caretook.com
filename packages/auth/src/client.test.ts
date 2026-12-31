import { afterEach, describe, expect, it, vi } from "vitest";

import { createCaretookAuthClient } from "./client";
import { TWO_FACTOR_HEADER } from "./twoFactorHeader";

const API = "https://caretook.example";

/** The network, stubbed: answers `get-session` with `setToken` as `set-auth-token`, records each request. */
function stubNetwork(setToken?: string) {
  const sent: Request[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      sent.push(new Request(input, init));
      const headers = new Headers({ "content-type": "application/json" });
      if (setToken) headers.set("set-auth-token", setToken);
      return Promise.resolve(new Response(JSON.stringify(null), { status: 200, headers }));
    }),
  );
  return sent;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the auth client's bearer token (the native app)", () => {
  it("sends the kept token on each request and keeps a new one the server sends", async () => {
    const sent = stubNetwork("signed.new");
    let kept: string | null = "signed.old";
    const client = createCaretookAuthClient(API, {
      get: () => Promise.resolve(kept),
      set: (token) => {
        kept = token;
        return Promise.resolve();
      },
    });
    await client.getSession();
    expect(sent[0]?.headers.get("authorization")).toBe("Bearer signed.old");
    expect(kept).toBe("signed.new");
  });

  it("keeps the token it has when an answer brings none, or its request was ended first", async () => {
    let kept = "signed.old";
    const client = createCaretookAuthClient(API, {
      get: () => Promise.resolve(kept),
      set: (token) => Promise.resolve(void (kept = token)),
    });
    vi.stubGlobal("fetch", () =>
      Promise.resolve(Response.json({ message: "Another account" }, { status: 400 })),
    );
    await client.$fetch("/native-handback/redeem", { method: "POST", body: {} });
    expect(kept).toBe("signed.old");
    const ended = new AbortController();
    let reached = false;
    vi.stubGlobal("fetch", (_input: unknown, init?: RequestInit) => {
      reached = true;
      ended.abort();
      return init?.signal?.aborted
        ? Promise.reject(new DOMException("Aborted", "AbortError"))
        : Promise.resolve(Response.json({}, { headers: { "set-auth-token": "signed.late" } }));
    });
    await expect(
      client.$fetch("/native-handback/redeem", { method: "POST", body: {}, signal: ended.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(reached).toBe(true);
    expect(kept).toBe("signed.old");
  });

  it("sends no header with no token kept", async () => {
    const sent = stubNetwork();
    const client = createCaretookAuthClient(API, {
      get: () => Promise.resolve(null),
      set: () => Promise.resolve(),
    });
    await client.getSession();
    expect(sent[0]?.headers.get("authorization")).toBeNull();
  });

  it("neither sends nor keeps a token on the web (no store)", async () => {
    const sent = stubNetwork("signed.new");
    const client = createCaretookAuthClient(API);
    await client.getSession();
    expect(sent[0]?.headers.get("authorization")).toBeNull();
  });
});

describe("the native app's two-factor challenge", () => {
  it("is sent back after a sign-in answered with one, and dropped once the server clears it", async () => {
    const sent: Request[] = [];
    const answers = ["better-auth.two_factor=key.sig%3D", "better-auth.two_factor=", null];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        sent.push(new Request(input, init));
        const headers = new Headers({ "content-type": "application/json" });
        const answer = answers.shift();
        if (answer !== null && answer !== undefined) headers.set(TWO_FACTOR_HEADER, answer);
        return Promise.resolve(new Response(JSON.stringify(null), { status: 200, headers }));
      }),
    );
    const client = createCaretookAuthClient(API, {
      get: () => Promise.resolve(null),
      set: () => Promise.resolve(),
    });
    await client.getSession(); // the sign-in that made the challenge
    await client.getSession(); // the code, which clears it
    await client.getSession();
    expect(sent.map((r) => r.headers.get(TWO_FACTOR_HEADER))).toEqual([
      null,
      "better-auth.two_factor=key.sig%3D",
      null,
    ]);
  });
});

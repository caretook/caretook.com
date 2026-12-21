import { afterEach, describe, expect, it, vi } from "vitest";

import { createCaretookAuthClient } from "./client";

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

import { expect, it, vi } from "vitest";
import { googleNamed, rememberGoogle } from "./useGoogleStatus";

// How the app names Google Calendar where the server has none set up (B-5326).
const none = { connected: false, configured: false } as const;
const ready = { connected: false, configured: true } as const;

it("says on the website that Google Calendar is coming, once it knows", () => {
  expect(googleNamed(none, "web")).toBe("soon");
  for (const status of [null, ready]) expect(googleNamed(status, "web")).toBe("named");
});

it("doesn't name it in the phone apps until the server says it is there", () => {
  for (const status of [null, none]) expect(googleNamed(status, "native")).toBe("unnamed");
  expect(googleNamed(ready, "native")).toBe("named");
});

it("goes by what the server last said in the phone apps while it isn't known", () => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  });
  rememberGoogle(ready);
  expect(googleNamed(null, "native")).toBe("named");
  expect(googleNamed(none, "native")).toBe("unnamed");
  rememberGoogle(none);
  expect(googleNamed(null, "native")).toBe("unnamed");
  vi.unstubAllGlobals();
});

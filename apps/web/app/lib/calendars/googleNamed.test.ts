import { expect, it } from "vitest";
import { googleNamed } from "./useGoogleStatus";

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

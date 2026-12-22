import { describe, expect, it } from "vitest";
import { memberStatusLine } from "./memberStatus";

describe("memberStatusLine", () => {
  it("says the last sign-in, and nothing without one", () => {
    expect(memberStatusLine({ emailVerified: false, lastSignInAt: null }, "en-US")).toBeNull();
    expect(memberStatusLine({ emailVerified: true, lastSignInAt: "2026-11-22T18:30:00.000Z" }, "en-US")).toBe(
      "Last signed in Nov 22, 2026",
    );
  });
});

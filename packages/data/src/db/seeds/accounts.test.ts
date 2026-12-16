import { describe, expect, it } from "vitest";

import { isCurrentHash } from "./accounts";

// The staging password rotation's check of a stored hash.

describe("isCurrentHash", () => {
  it("rotates a hash Better Auth can't read, and fails the seed on any other error", async () => {
    expect(await isCurrentHash("not-a-hash", "a-fictional-seed-password")).toBe(false);
    const broken = () => Promise.reject(new Error("scrypt: memory limit exceeded"));
    await expect(isCurrentHash("salt:key", "a-fictional-seed-password", broken)).rejects.toThrow(
      "memory limit",
    );
  });
});

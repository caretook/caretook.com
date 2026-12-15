import { describe, expect, it } from "vitest";
import { isNetworkError } from "./networkError";

describe("isNetworkError", () => {
  it("is true for a TypeError, which fetch rejects with when the call never arrives", () => {
    expect(isNetworkError(new TypeError("Failed to fetch"))).toBe(true);
  });

  it("is false for other errors and non-errors", () => {
    expect(isNetworkError(new Error("boom"))).toBe(false);
    expect(isNetworkError("Failed to fetch")).toBe(false);
    expect(isNetworkError(null)).toBe(false);
  });
});

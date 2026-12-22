import { describe, expect, test } from "vitest";
import { withParam } from "./withParam";

describe("withParam", () => {
  test("sets a key on an empty search", () => {
    expect(withParam("", "q", "a")).toBe("?q=a");
  });

  test("replaces a key and keeps the others in order", () => {
    expect(withParam("?a=1&q=x&b=2", "q", "y")).toBe("?a=1&q=y&b=2");
  });

  test("drops a key on null and on an empty value", () => {
    expect(withParam("?a=1&q=x", "q", null)).toBe("?a=1");
    expect(withParam("?a=1&q=x", "q", "")).toBe("?a=1");
  });

  test("gives an empty string when the last key is dropped", () => {
    expect(withParam("?q=x", "q", null)).toBe("");
  });

  test("round-trips a value with a space or an ampersand", () => {
    const search = withParam("", "q", "a b&c");
    expect(new URLSearchParams(search).get("q")).toBe("a b&c");
  });
});

import { describe, expect, it } from "vitest";
import { shouldRevalidate } from "./revalidate";

describe("shouldRevalidate", () => {
  it("skips the loader after a submission, even when the default would run it", () => {
    expect(shouldRevalidate({ formMethod: "POST", defaultShouldRevalidate: true })).toBe(false);
  });

  it.each([true, false])("follows the default (%s) when nothing was submitted", (defaultShouldRevalidate) => {
    expect(shouldRevalidate({ formMethod: undefined, defaultShouldRevalidate })).toBe(
      defaultShouldRevalidate,
    );
  });
});

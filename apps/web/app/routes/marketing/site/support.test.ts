import { expect, test } from "vitest";
import { readSupportLink } from "./support";

// A malformed `.env` value must hide the button, not make `supportLinkFor` throw at render.
test("only an https address is read as the support link", () => {
  expect(readSupportLink("  https://buy.stripe.com/test_example  ")).toBe(
    "https://buy.stripe.com/test_example",
  );
  for (const value of [undefined, "  ", "buy.stripe.com/test_example", "http://buy.stripe.com/test_example"])
    expect(readSupportLink(value), value).toBeNull();
});

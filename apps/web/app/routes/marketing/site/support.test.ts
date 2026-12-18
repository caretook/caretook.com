import { expect, test, vi } from "vitest";
import { readSupportLink } from "./support";

// A malformed `.env` value must hide the button, not make `supportLinkFor` throw at render.
test("only an https address is read as the support link", () => {
  expect(readSupportLink("  https://buy.stripe.com/test_example  ")).toBe(
    "https://buy.stripe.com/test_example",
  );
  for (const value of [undefined, "  ", "buy.stripe.com/test_example", "http://buy.stripe.com/test_example"])
    expect(readSupportLink(value), value).toBeNull();
});

// A local `.env` typo would otherwise hide the button with no trace; unset is the normal case and stays quiet.
test("a set but malformed link warns once, naming the variable; unset or blank doesn't", async () => {
  vi.resetModules();
  const { readSupportLink: read } = await import("./support");
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  try {
    expect(read(undefined)).toBeNull();
    expect(read("   ")).toBeNull();
    expect(warn).not.toHaveBeenCalled();
    expect(read("http://buy.stripe.com/test_example")).toBeNull();
    expect(read("buy.stripe.com/test_example")).toBeNull();
    expect(warn).toHaveBeenCalledOnce();
    expect(String(warn.mock.calls[0]?.[0])).toContain("SUPPORT_PAYMENT_LINK");
    expect(String(warn.mock.calls[0]?.[0])).not.toContain("buy.stripe.com");
  } finally {
    warn.mockRestore();
  }
});

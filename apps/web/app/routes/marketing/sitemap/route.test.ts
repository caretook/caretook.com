import { afterEach, expect, test, vi } from "vitest";

import { loader } from "./route";

const LINK = "https://buy.stripe.com/test_example";

const listed = async () => {
  const xml = await loader().text();
  return ["/support", "/es/support"].filter((path) => xml.includes(`${path}</loc>`));
};

afterEach(() => {
  vi.unstubAllEnvs();
});

// On Vercel the sitemap is served by the function at runtime, where SUPPORT_PAYMENT_LINK is unset (the
// build alone gets it): Support must follow the build's link, which also decides whether its page exists.
test("lists both Support addresses when the build had a support link, whatever the runtime env says", async () => {
  vi.stubEnv("BUILD_SUPPORT_LINK", LINK);
  vi.stubEnv("SUPPORT_PAYMENT_LINK", undefined);
  expect(await listed()).toEqual(["/support", "/es/support"]);

  vi.stubEnv("BUILD_SUPPORT_LINK", "");
  vi.stubEnv("SUPPORT_PAYMENT_LINK", LINK);
  expect(await listed()).toEqual([]);
});

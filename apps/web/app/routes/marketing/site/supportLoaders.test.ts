import { afterEach, expect, test, vi } from "vitest";

import { loader as layoutLoader } from "../layout/route";
import { loader as supportLoader } from "../support/route";

const LINK = "https://buy.stripe.com/test_example";

afterEach(() => {
  vi.unstubAllEnvs();
});

// SUPPORT_PAYMENT_LINK is set only at build, never on Vercel: a marketing page or `.data` the function
// serves must keep the footer and FAQ link, and Support its page, by the link the build saw.
test("the frame and the Support page follow the build's support link, whatever the runtime env says", () => {
  vi.stubEnv("BUILD_SUPPORT_LINK", LINK);
  vi.stubEnv("SUPPORT_PAYMENT_LINK", undefined);
  expect.soft(layoutLoader().supportLink).toBe(LINK);
  expect.soft(supportLoader).not.toThrow();

  vi.stubEnv("BUILD_SUPPORT_LINK", "");
  vi.stubEnv("SUPPORT_PAYMENT_LINK", LINK);
  expect.soft(layoutLoader().supportLink).toBeNull();
  expect.soft(supportLoader).toThrow(expect.objectContaining({ init: { status: 404 } }));
});

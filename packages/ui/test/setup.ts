// The kit's component tests (Vitest's `ui:components` project): the kit's
// stylesheet alone, and a clean page before each test.
import "./kit.css";
// Registers `getByCss` on `page` and every locator.
import "./locators";

import { afterEach, beforeEach } from "vitest";
import { cleanup } from "vitest-browser-react";
import { fastMotion } from "./motion";
import { resetPage } from "./render";

document.documentElement.lang = "en";
document.body.className = "min-h-dvh bg-base-200 text-base-content";

afterEach(async () => {
  await cleanup();
  resetPage();
});

// Overlays open and close at a tenth of their length (test/motion.ts).
beforeEach(() => {
  fastMotion();
});

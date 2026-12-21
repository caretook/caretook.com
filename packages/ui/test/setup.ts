// The kit's component tests (Vitest's `ui:components` project): the kit's
// stylesheet alone, and a clean page before each test.
import "./kit.css";
// Registers `getByCss` on `page` and every locator.
import "./locators";

import { afterEach, beforeEach } from "vitest";
import { cleanup } from "vitest-browser-react";
import { clearToasts } from "../src/toastQueue";
import { fastMotion } from "./motion";
import { resetPage } from "./render";

document.documentElement.lang = "en";
document.body.className = "min-h-dvh bg-base-200 text-base-content";

afterEach(async () => {
  await cleanup();
  resetPage();
  // The toast queue is module state: no test's toasts wait into the next.
  clearToasts();
});

// Overlays open and close at a tenth of their length (test/motion.ts).
beforeEach(() => {
  fastMotion();
});

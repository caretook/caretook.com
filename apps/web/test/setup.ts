// First: react-dom reads what it turns off as it loads.
import { skipOwnerStacks } from "./reactDebug";
// Before any database opens: SQLite's code compiles once a page.
import "./wasmModules";
import "~/app.css";

import { afterEach, beforeAll, beforeEach, vi } from "vitest";
import { cleanup } from "vitest-browser-react";
import { clearToasts } from "~/components/ui/toastQueue";
import { DEVICE_FILES_DB } from "~/lib/documents/deviceFiles";
import { applyLanguage, LANGUAGE_KEY } from "~/lib/i18n/language";
import { deviceText } from "~/lib/i18n/text";
import { clearTodoUndo } from "~/lib/todos/todoUndo";
import { closeDevices } from "./device";
import { TEST_NOW } from "./found";
import { shortGuard } from "./holdTimers";
import { fastMotion } from "./motion";
// Registers `getByCss` on `page` and every locator.
import "./locators";
// A click on an element ready for it skips Playwright's actionability wait.
import "./click";

// A React that no longer has the count would lose the saving and say nothing.
if (!skipOwnerStacks()) throw new Error("React's owner stack count has moved: see test/reactDebug.ts");

// The page as root.tsx renders it: the body's classes and the document's language.
document.documentElement.lang = "en";
document.body.className = "min-h-dvh bg-base-200 text-base-content";

// The files of one worker share a browser context, so what one leaves in IndexedDB the next one finds, and
// only localStorage is cleared after each test (`closeDevices`): five files left waiting to upload made another
// file's Sign out ask about them first (B-4683). So each file starts with none.
beforeAll(
  () =>
    new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase(DEVICE_FILES_DB);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error ?? new Error("Couldn't clear the device's files"));
    }),
);

// Every component test (Vitest's `web:components` project) runs with the
// app's stylesheet (Tailwind and daisyUI), and starts from a clean page:
// the screen unmounts before its database closes, so no watch outlives it.
afterEach(async () => {
  vi.useRealTimers();
  await cleanup();
  // The toast queue and the todo tick's Undo offer are module state: no
  // test's toasts wait, or ticks join, into the next.
  clearToasts();
  clearTodoUndo();
  await closeDevices();
  // English (and en-US, in the project's browser) for every test: one that chose another language leaves it behind.
  // Asked for, not only shown, so text still arriving and a later entry into the app stay out of it too.
  await applyLanguage("en");
  if (deviceText.language !== "en") await deviceText.changeLanguage("en");
  localStorage.removeItem(LANGUAGE_KEY);
  document.cookie = `${LANGUAGE_KEY}=; Path=/; Max-Age=0`;
});

// Every test runs on the same clock: `TEST_NOW` (test/found.ts), 2027-06-09 at
// 12:00 in the browser's zone, moving with real time. A fixed date keeps a test
// from passing on one day and failing on another (month ends, daylight-saving
// changes, weekdays), and a fixed time keeps fixtures minutes and hours before
// now on the same day (B-225). Module-level fixtures read the clock as they
// load, so it is set here, before the test file's imports, and set again
// before each test, so one test's time can't leak into the next. It is a fixed
// offset on the real clock (not fake timers), so milliseconds keep moving (ids
// built from `updated_at` stay unique) and a test's own `vi.useFakeTimers` /
// `fixClock` takes over and restores to this clock; `afterEach` restores it in
// case the test didn't. The harness's deadlines use `performance.now()`, which
// neither this nor a faked `Date` moves. `VITE_TEST_CLOCK=00:30 pnpm
// test:components …` runs at another time of day.
const RealDate = Date;
let offset = TEST_NOW - RealDate.now();
globalThis.Date = new Proxy(RealDate, {
  apply: () => new RealDate(RealDate.now() + offset).toString(),
  construct: (target, args: ConstructorParameters<DateConstructor>, newTarget) =>
    Reflect.construct(target, args.length ? args : [target.now() + offset], newTarget) as object,
  get: (target, key) =>
    key === "now" ? (): number => target.now() + offset : (Reflect.get(target, key, target) as unknown),
});

beforeEach(() => {
  offset = TEST_NOW - RealDate.now();
  // Overlays open and close at a tenth of their length (test/motion.ts).
  fastMotion();
  shortGuard();
  // No page is idle: what the app readies then (Jot's sheet and its reads, on every group page, and the long
  // list of medicine names) was a tenth of a framed test's time, and few tests are about it. One that is puts
  // back the browser's own, read as its file loads (`quickEntryFirstOpen`).
  window.requestIdleCallback = () => 0;
});

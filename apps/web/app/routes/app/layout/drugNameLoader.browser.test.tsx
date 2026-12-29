import { expect, test } from "vitest";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useDrugNames } from "~/lib/medications/drugNames";
import { MEDICATION_NAMES } from "~/lib/medications/medicationNameList";
import { renderWithDevice } from "../../../../test/device";
import { TEST_GROUP } from "../../../../test/fixtures";

// The app's frame asks for the long list of medicine names in the page's idle time, which the setup
// (test/setup.ts) gives no other test. A file of its own: the list is asked for once a page. That Jot is
// readied then too is quickEntryFirstOpen's.

/** A screen that says how many names there are to suggest. */
const Screen = () => <main data-names={useDrugNames().suggestedFor(null).names.length} />;
const names = () => Number(document.querySelector("[data-names]")?.getAttribute("data-names"));

test("the frame asks for the long list of medicine names once the page is idle", async () => {
  const waiting: IdleRequestCallback[] = [];
  window.requestIdleCallback = (run) => waiting.push(run);
  await renderWithDevice({
    route: { path: "/app/groups/:groupId/*", module: { default: Screen } },
    url: appUrls.timeline(TEST_GROUP.id),
    frame: true,
  });
  await expect.poll(() => waiting.length).toBeGreaterThan(0);
  expect(names()).toBe(MEDICATION_NAMES.length);

  // Idle from here on: the loader is a chunk of its own, so its ask may come after Jot's.
  const idle = () => waiting.splice(0).forEach((run) => run({ didTimeout: false, timeRemaining: () => 50 }));
  await expect
    .poll(() => {
      idle();
      return names();
    })
    .toBeGreaterThan(MEDICATION_NAMES.length);
});

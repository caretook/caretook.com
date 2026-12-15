import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../test/device";
import { fx, TEST_GROUP } from "../../../test/fixtures";
import { PROBE } from "../../../test/probe";
import { JOT } from "./quickEntryCopy";

// A quick double tap on the phone tab bar's Jot circle: the first tap opens
// the sheet over the circle, so the second lands on its backdrop, which would
// close it at once (B-1506). For a moment after opening, a tap outside is
// ignored; the sheet's own Close still closes it then.

const jot = () => page.getByRole("button", { name: JOT, exact: true });
const sheet = () => page.getByRole("dialog", { name: JOT });
const frames = (n: number): Promise<void> =>
  new Promise((resolve) =>
    requestAnimationFrame(() => (n > 1 ? void frames(n - 1).then(resolve) : resolve())),
  );

test("a double tap on the Jot circle leaves Jot open, its box focused, and Close right after still closes it", async () => {
  await renderWithDevice({
    route: PROBE,
    url: `/app/groups/${TEST_GROUP.id}/timeline`,
    frame: true,
    fixtures: [fx.note({ text: "Slept well" })],
  });
  await expect.element(jot()).toBeVisible();
  await userEvent.dblClick(jot());
  await expect.element(sheet()).toBeVisible();
  // A dismissal marks the overlay closing at once, before its exit plays.
  await frames(10);
  expect(document.querySelector('[data-sheet="overlay"][data-closing]')).toBeNull();
  expect(document.querySelector("[role=dialog] [data-quick-entry]")).not.toBeNull();
  await expect.element(sheet().getByRole("textbox", { name: "What happened?" })).toHaveFocus();

  await userEvent.click(sheet().getByRole("button", { name: "Close" }));
  await expect.element(sheet()).not.toBeInTheDocument();
});

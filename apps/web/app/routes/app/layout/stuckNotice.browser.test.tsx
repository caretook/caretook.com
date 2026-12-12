import { common, frame } from "@caretook/data/i18n";
import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { textOf } from "~/lib/i18n/text";
import { stuckDatabase } from "~/lib/sync/stuckDatabase";
import { renderWithDevice } from "../../../../test/device";
import { fx, TEST_GROUP } from "../../../../test/fixtures";
import { PROBE } from "../../../../test/probe";
import { useStuckNotice } from "./useStuckNotice";

// The stuck notice (a toast from the frame, no time limit): the local database
// stopped answering after a resume (lib/sync/resumeCheck.ts sets the store).

const notice = () => page.getByRole("alertdialog", { name: textOf(frame)("stuck.message") });

/** The hook with the test's own reload. No toast region: the test device has one. */
function Notice({ reload }: { reload: () => void }) {
  useStuckNotice(reload);
  return null;
}

afterEach(() => stuckDatabase.set(null));

describe("the stuck notice", () => {
  test("the frame shows none while the database answers, one when it is stuck, and closes it when it answers again", async () => {
    await renderWithDevice({
      route: PROBE,
      url: `/app/groups/${TEST_GROUP.id}/timeline`,
      frame: true,
      fixtures: [fx.note({ text: "Slept well" })],
    });
    await expect.element(page.getByText("Slept well")).toBeVisible();
    expect(document.querySelector("[data-stuck-notice]")).toBeNull();
    stuckDatabase.set(1);
    await expect.element(notice()).toBeVisible();
    stuckDatabase.set(null);
    await expect.element(notice()).not.toBeInTheDocument();
  });

  test("dismissed with its x, it shows again for a new stuck time", async () => {
    await renderWithDevice({ element: <Notice reload={vi.fn()} /> });
    stuckDatabase.set(1);
    await expect.element(notice()).toBeVisible();
    await userEvent.click(notice().getByRole("button", { name: textOf(common)("kit.dismiss") }));
    await expect.element(notice()).not.toBeInTheDocument();
    stuckDatabase.set(2);
    await expect.element(notice()).toBeVisible();
  });

  test("Reload reloads once", async () => {
    const reload = vi.fn();
    await renderWithDevice({ element: <Notice reload={reload} /> });
    stuckDatabase.set(1);
    await userEvent.click(notice().getByRole("button", { name: textOf(frame)("update.reload") }));
    await expect.element(notice()).not.toBeInTheDocument();
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

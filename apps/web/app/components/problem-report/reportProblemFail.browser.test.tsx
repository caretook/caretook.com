import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { SUPPORT_EMAIL } from "~/lib/app-shell/supportEmail";
import { renderWithDevice } from "../../../test/device";
import { TEST_GROUP, TEST_USER } from "../../../test/fixtures";
import { PROBE } from "../../../test/probe";

// The report sheet whose code can't load (a first use offline, say).

vi.mock("./ReportSheet", () => {
  throw new Error("no chunk");
});

test("the support address shows, as an email link, and the page stays", async () => {
  await renderWithDevice({ route: PROBE, url: `/app/groups/${TEST_GROUP.id}/timeline`, frame: true });
  await userEvent.click(page.getByRole("button", { name: `Account menu for ${TEST_USER.name}` }));
  await userEvent.click(page.getByRole("menuitem", { name: "Report a problem" }));
  await expect
    .element(page.getByRole("link", { name: SUPPORT_EMAIL }))
    .toHaveAttribute("href", `mailto:${SUPPORT_EMAIL}`);
  // Counted while it loads: a failed chunk then doesn't reload the page.
  await expect.poll(() => window.optionalChunks).toBe(0);
});

import type { DeviceRoute } from "../../../../test/device";

import { useState } from "react";
import { Link } from "react-router";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../test/device";
import { TEST_GROUP, TEST_USER } from "../../../../test/fixtures";
import { UsageRecorder } from "./UsageRecorder";

// The page opens the /app frame records for usage counts: which screen and
// group, once per screen, and the recorder's start and stop.

const usage = vi.hoisted(() => {
  const stop = vi.fn();
  return { stop, startUsage: vi.fn<(userId: string) => () => void>(() => stop), track: vi.fn() };
});
vi.mock("~/lib/usage-analytics/usage", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  startUsage: usage.startUsage,
  track: usage.track,
}));

beforeEach(() => vi.clearAllMocks());

const TIMELINE = `/app/groups/${TEST_GROUP.id}/timeline`;
const PROVIDERS = `/app/groups/${TEST_GROUP.id}/providers`;

const screen = (path: string, id: string): DeviceRoute => ({
  path,
  id,
  module: {
    default: () => (
      <main>
        <Link to={PROVIDERS}>Fictional providers link</Link>
        <Link to="?fictional=1">Fictional filter link</Link>
        <Link to="/app/settings">Fictional settings link</Link>
      </main>
    ),
  },
});

const ROUTES = [
  screen("/app/groups/:groupId/timeline", "routes/app/groups/timeline/route"),
  screen("/app/groups/:groupId/providers", "routes/app/groups/providers/route"),
  screen("/app/settings", "routes/app/settings/route"),
];

const opened = (name: string, groupId: string | undefined) => ["page.opened", { screen: name }, groupId];

describe("usage counts on the frame", () => {
  test("each screen is tracked once, with its group; a search param change isn't", async () => {
    const device = await renderWithDevice({ route: ROUTES, url: TIMELINE, frame: true });
    await expect.poll(() => usage.track.mock.calls).toEqual([opened("groups/timeline", TEST_GROUP.id)]);
    expect(usage.startUsage.mock.calls).toEqual([[TEST_USER.id]]);

    await userEvent.click(page.getByRole("link", { name: "Fictional filter link" }));
    await expect.poll(() => device.location()).toBe(`${TIMELINE}?fictional=1`);
    await device.settle();
    expect(usage.track).toHaveBeenCalledTimes(1);

    await userEvent.click(page.getByRole("link", { name: "Fictional providers link" }));
    await expect.poll(() => usage.track.mock.calls.length).toBe(2);
    expect(usage.track.mock.lastCall).toEqual(opened("groups/providers", TEST_GROUP.id));

    await userEvent.click(page.getByRole("link", { name: "Fictional settings link" }));
    await expect.poll(() => usage.track.mock.calls.length).toBe(3);
    expect(usage.track.mock.lastCall).toEqual(opened("settings", undefined));
  });

  test("leaving stops the recorder", async () => {
    function Signed() {
      const [shown, setShown] = useState(true);
      return (
        <>
          <button type="button" onClick={() => setShown(false)}>
            Fictional leave
          </button>
          {shown && <UsageRecorder userId={TEST_USER.id} />}
        </>
      );
    }
    await renderWithDevice({ element: <Signed />, url: "/app" });
    await expect.poll(() => usage.startUsage.mock.calls).toEqual([[TEST_USER.id]]);
    expect(usage.stop).not.toHaveBeenCalled();
    await userEvent.click(page.getByRole("button", { name: "Fictional leave" }));
    await expect.poll(() => usage.stop.mock.calls.length).toBe(1);
  });
});

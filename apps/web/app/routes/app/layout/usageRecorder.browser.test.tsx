import type { DeviceRoute } from "../../../../test/device";

import { useState } from "react";
import { Link } from "react-router";
import { beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { track, usageQueueKey } from "~/lib/usage-analytics/usage";
import { renderWithDevice } from "../../../../test/device";
import { TEST_GROUP, TEST_USER } from "../../../../test/fixtures";
import { UsageRecorder } from "./UsageRecorder";

// The page opens the /app frame records for usage counts: which screen and
// group, once per screen, and the recorder's start and stop. Read from the
// signed-in user's queue on the device (offline, so nothing leaves it).

type Queued = { name: string; groupId?: string; fields: { screen: string } };

const queued = () =>
  (JSON.parse(localStorage.getItem(usageQueueKey(TEST_USER.id)) ?? "[]") as Queued[]).map(
    ({ name, fields, groupId }) => [name, fields.screen, groupId],
  );

beforeEach(() => localStorage.removeItem(usageQueueKey(TEST_USER.id)));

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

const opened = (name: string, groupId?: string) => ["page.opened", name, groupId];

describe("usage counts on the frame", () => {
  test("each screen is tracked once, with its group; a search param change isn't", async () => {
    const device = await renderWithDevice({ route: ROUTES, url: TIMELINE, frame: true });
    const timeline = opened("groups/timeline", TEST_GROUP.id);
    await expect.poll(queued).toEqual([timeline]);

    await userEvent.click(page.getByRole("link", { name: "Fictional filter link" }));
    await expect.poll(() => device.location()).toBe(`${TIMELINE}?fictional=1`);
    await device.settle();
    expect(queued()).toEqual([timeline]);

    await userEvent.click(page.getByRole("link", { name: "Fictional providers link" }));
    const providers = opened("groups/providers", TEST_GROUP.id);
    await expect.poll(queued).toEqual([timeline, providers]);

    await userEvent.click(page.getByRole("link", { name: "Fictional settings link" }));
    await expect.poll(queued).toEqual([timeline, providers, opened("settings")]);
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
    await expect.poll(() => queued().length).toBe(1);
    await userEvent.click(page.getByRole("button", { name: "Fictional leave" }));
    track("page.opened", { screen: "settings" });
    expect(queued()).toHaveLength(1);
  });
});

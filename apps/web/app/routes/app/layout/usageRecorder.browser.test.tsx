import type { DeviceRoute } from "../../../../test/device";

import { StrictMode, useState } from "react";
import { createRoutesStub, Link } from "react-router";
import { beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { track, usageQueueKey } from "~/lib/usage-analytics/usage";
import { renderWithDevice } from "../../../../test/device";
import { TEST_GROUP, TEST_USER } from "../../../../test/fixtures";
import { UsageRecorder } from "./UsageRecorder";

// The page opens the /app frame records for usage counts: which screen and
// group, once per screen, and the recorder's start and stop. Read from the
// signed-in user's queue on the device (offline, so nothing leaves it).

type Queued = { name: string; groupId?: string; fields: { screen: string } };

const OTHER_USER_ID = "00000000-0000-4000-8000-0000000fe762";

const queuedFor = (userId: string) =>
  (JSON.parse(localStorage.getItem(usageQueueKey(userId)) ?? "[]") as Queued[]).map(
    ({ name, fields, groupId }) => [name, fields.screen, groupId],
  );
const queued = () => queuedFor(TEST_USER.id);

beforeEach(() => {
  localStorage.removeItem(usageQueueKey(TEST_USER.id));
  localStorage.removeItem(usageQueueKey(OTHER_USER_ID));
});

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

  test("another user on the same screen records their page open", async () => {
    function Switching() {
      const [userId, setUserId] = useState<string>(TEST_USER.id);
      return (
        <>
          <button type="button" onClick={() => setUserId(OTHER_USER_ID)}>
            Fictional switch user
          </button>
          <UsageRecorder userId={userId} />
        </>
      );
    }
    const device = await renderWithDevice({ element: <Switching />, url: "/app" });
    await expect.poll(() => queued().length).toBe(1);
    await userEvent.click(page.getByRole("button", { name: "Fictional switch user" }));
    await expect.poll(() => queuedFor(OTHER_USER_ID).length).toBe(1);
    await device.settle();
    expect(queued()).toHaveLength(1);
  });

  // As entry.client.tsx mounts the app: StrictMode at a root reruns each effect
  // on mount (the device's element mounts after its router's first commit, where
  // it doesn't). The device stays for its offline recorder setup.
  test("under StrictMode the first screen is tracked once", async () => {
    await renderWithDevice({ element: null, url: "/app" });
    const Strict = createRoutesStub([
      { id: "strict", path: "/app", Component: () => <UsageRecorder userId={TEST_USER.id} /> },
    ]);
    await render(
      <StrictMode>
        <Strict initialEntries={["/app"]} />
      </StrictMode>,
    );
    await expect.poll(() => queued().length).toBe(1);
    expect(queued()).toHaveLength(1);
  });
});

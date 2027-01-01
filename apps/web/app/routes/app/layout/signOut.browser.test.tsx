import type { DeviceRoute } from "../../../../test/device";

import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../test/device";
import { found, waitUntil } from "../../../../test/found";
import { TEST_GROUP, TEST_RECIPIENT, TEST_USER } from "../../../../test/fixtures";
import { PROBE } from "../../../../test/probe";
import { frame } from "@caretook/data/i18n";
import { signOutWarning } from "~/components/shell";
import { textOf } from "~/lib/i18n/text";
import * as account from "../settings/account/route";

// Sign out (B-290), in the account menu and Settings > Account (B-3049): with nothing
// waiting to upload it posts to /sign-out at once; with changes waiting it
// asks first in a native dialog with the count. "Stay signed in" does
// nothing, "Sign out anyway" posts. The wipe and the server's half are the
// sign-out route's (session-end checks them end to end).

const signOutRoute = (answered?: Promise<void>) => {
  const posts: unknown[] = [];
  const route: DeviceRoute = {
    path: "/sign-out",
    module: {
      clientAction: async ({ request }: { request: Request }) => {
        posts.push([request.method, (await request.formData()).get("userId")]);
        await answered;
        return null;
      },
      default: () => <p>Signed out</p>,
    },
  };
  return { route, posts };
};

const POSTED = [["POST", TEST_USER.id]];

const PLACES = [
  {
    place: "the account menu",
    url: `/app/groups/${TEST_GROUP.id}/timeline`,
    press: async () => {
      await userEvent.click(page.getByRole("button", { name: `Account menu for ${TEST_USER.name}` }));
      await userEvent.click(page.getByRole("menuitem", { name: "Sign out", exact: true }));
    },
  },
  {
    place: "Settings > Account",
    url: "/app/settings/account",
    press: () => userEvent.click(page.getByRole("button", { name: "Sign out", exact: true })),
  },
];

const open = async (url: string, waiting: number, answered?: Promise<void>) => {
  const signOut = signOutRoute(answered);
  const device = await renderWithDevice({
    route: [PROBE, { path: "/app/settings/account", module: account }, signOut.route],
    url,
    frame: true,
  });
  for (let i = 0; i < waiting; i++)
    await device.db.powersync.execute(
      `INSERT INTO timeline_entry (id, group_id, recipient_id, kind, occurred_at, title)
       VALUES (?, ?, ?, 'note', '2027-06-09T12:00:00.000000Z', ?)`,
      [crypto.randomUUID(), TEST_GROUP.id, TEST_RECIPIENT.id, `Fictional note ${i}`],
    );
  await device.settle();
  if (waiting) expect(await device.queued()).toHaveLength(waiting);
  return { device, posts: signOut.posts };
};

const dialog = () => document.querySelector("dialog");

describe.each(PLACES)("Sign out in $place", ({ url, press }) => {
  test("with nothing waiting: posts at once, no dialog", async () => {
    const { posts } = await open(url, 0);
    await press();
    await expect.poll(() => posts).toEqual(POSTED);
    expect(dialog()?.open ?? false).toBe(false);
  });

  test("while it is under way, a toast says so", async () => {
    let answer = () => {};
    const { posts } = await open(url, 0, new Promise((resolve) => (answer = resolve)));
    await press();
    await expect.element(page.getByText(frame.text.signOut.busy)).toBeVisible();
    expect(posts).toEqual(POSTED);
    answer();
    await expect.element(page.getByText("Signed out")).toBeVisible();
  });

  test("with changes waiting: asks with the count; Stay signed in does nothing, Sign out anyway posts", async () => {
    const { posts, device } = await open(url, 2);
    await press();
    const open_ = await found(() => document.querySelector("dialog[open]"));
    expect(open_.textContent).toContain(signOutWarning(2).title);
    expect(open_.textContent).toContain(signOutWarning(2).message);
    await userEvent.click(page.getByRole("button", { name: "Stay signed in" }));
    await waitUntil(() => !dialog()?.open);
    expect(posts).toEqual([]);
    expect(device.location()).toBe(url);
    expect(await device.queued()).toHaveLength(2);

    await press();
    await found(() => document.querySelector("dialog[open]"));
    await userEvent.click(page.getByRole("button", { name: "Sign out anyway" }));
    await expect.poll(() => posts).toEqual(POSTED);
  });
});

test("changes that reach the server while it asks: it says so, and still signs out only on a press", async () => {
  const { posts, device } = await open(PLACES[1]!.url, 1);
  await PLACES[1]!.press();
  const open_ = await found(() => document.querySelector("dialog[open]"));
  expect(open_.textContent).toContain(signOutWarning(1).title);
  // The upload ends, as PowerSync empties the queue.
  await device.db.powersync.execute("DELETE FROM ps_crud WHERE id > 0");
  await expect.poll(() => open_.textContent).toContain(textOf(frame)("signOut.sent.title"));
  expect(posts).toEqual([]);
  await userEvent.click(
    page.getByRole("dialog").getByRole("button", { name: textOf(frame)("signOut.sent.confirm") }),
  );
  await expect.poll(() => posts).toEqual(POSTED);
});

test("a change the server refuses while it asks still counts as lost, even on a row with one not saved already", async () => {
  const { device } = await open(PLACES[1]!.url, 1);
  const refuse = () =>
    device.db.powersync.execute("INSERT INTO unsaved_change (id, line_key) VALUES (?, 'provider:one')", [
      crypto.randomUUID(),
    ]);
  await refuse();
  await device.settle();
  await PLACES[1]!.press();
  const open_ = await found(() => document.querySelector("dialog[open]"));
  await expect.poll(() => open_.textContent).toContain(signOutWarning(2).title);
  await refuse();
  await device.db.powersync.execute("DELETE FROM ps_crud WHERE id > 0");
  await expect.poll(() => open_.textContent).toContain(signOutWarning(1).title);
});

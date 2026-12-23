import type { FunctionComponent } from "react";

import { Link } from "react-router";
import { afterAll, afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { forgetMyAvatar, saveMyAvatar } from "~/lib/app-shell/myAvatar";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useLiveQuery, useSyncState } from "~/lib/sync";
import { apiCalls } from "../../../../test/api";
import { renderWithDevice } from "../../../../test/device";
import { fx, TEST_GROUP, TEST_RECIPIENT, TEST_USER } from "../../../../test/fixtures";
import { OfflineBanner } from "./OfflineBanner";
import { SyncIndicator } from "./SyncIndicator";
import { UserMenu } from "./UserMenu";

// The frame's sync dot, offline banner and account menu render again only
// when what they show changes. A frame stand-in renders them with the props
// the /app frame gives, and renders itself on every write to the entries (a
// live query), as the frame does on a page's write steps. Each is counted
// at its own render, through a counting wrapper put in its `memo` (and
// taken out after). A link moves between two pages under the stand-in, as
// the frame stays across a navigation. In the real frame (`route.tsx`) a local write renders
// none of the frame itself (its live queries answer the same rows).

const renders = { sync: 0, banner: 0, menu: 0 };
const user = { ...TEST_USER };

type Memoized = { type: FunctionComponent<never> };

/** Count `memoized`'s renders under `key`; returns the undoing. Fails on a component that isn't `memo`. */
const counted = (memoized: object, key: keyof typeof renders) => {
  const memo = memoized as Memoized;
  const inner = memo.type as (props: object) => ReturnType<FunctionComponent>;
  if (typeof inner !== "function") throw new Error(`${key} isn't memoized`);
  memo.type = (props: object) => {
    renders[key] += 1;
    return inner(props);
  };
  return () => void (memo.type = inner);
};
const uncount = [counted(SyncIndicator, "sync"), counted(OfflineBanner, "banner"), counted(UserMenu, "menu")];
afterAll(() => uncount.forEach((undo) => undo()));

type Count = { n: number };
const COUNT_SQL = "SELECT count(*) AS n FROM timeline_entry";
const NONE: Count[] = [];

/** The store's queue count, outside the counted ones: a write has reached the sync state once it shows. */
function Waiting() {
  return <p data-waiting={useSyncState((s) => s.waiting) ?? ""} />;
}

function Frame() {
  const [count] = useLiveQuery<Count>(COUNT_SQL, [], NONE);
  return (
    <>
      <p data-entries={count?.n ?? ""} />
      <Waiting />
      <SyncIndicator />
      <OfflineBanner />
      <UserMenu user={user} groupId={TEST_GROUP.id} easy={null} severalGroups={false} />
      <Link to={appUrls.search(TEST_GROUP.id)}>Fictional next page</Link>
    </>
  );
}

/** One membership for every open: its id picks your default color. */
const ME = fx.member({ userId: TEST_USER.id });

const open = async (connected: boolean, api?: Record<string, (input: unknown) => unknown>) => {
  const d = await renderWithDevice({
    element: <Frame />,
    url: appUrls.timeline(TEST_GROUP.id),
    connected,
    api,
    role: null,
    fixtures: [ME],
  });
  // A Jot-style local write: a note on the timeline, queued for upload.
  const write = async (n: number) => {
    await d.db.powersync.execute(
      `INSERT INTO timeline_entry (id, group_id, recipient_id, kind, occurred_at, title)
       VALUES (?, ?, ?, 'note', '2027-06-09T12:00:00.000000Z', ?)`,
      [crypto.randomUUID(), TEST_GROUP.id, TEST_RECIPIENT.id, `Fictional note ${n}`],
    );
    await expect.poll(() => document.querySelector(`[data-entries="${n}"]`)).not.toBeNull();
    await expect.poll(() => document.querySelector(`[data-waiting="${n}"]`)).not.toBeNull();
    await d.settle();
  };
  await d.settle();
  for (const key of Object.keys(renders) as (keyof typeof renders)[]) renders[key] = 0;
  return { d, write };
};

describe("the frame's sync dot, offline banner and account menu", () => {
  test("online, a write renders the frame but none of them: its queued count isn't on screen", async () => {
    const { d, write } = await open(true);
    await write(1);
    expect(await d.queued()).toHaveLength(1);
    expect(renders).toMatchObject({ sync: 0, banner: 0, menu: 0 });
  });

  test("offline, each write's new waiting count renders the sync dot once, and neither of the others", async () => {
    const { write } = await open(false);
    await write(1);
    await expect.poll(() => renders.sync).toBe(1);
    await write(2);
    await expect.poll(() => renders.sync).toBe(2);
    expect(renders).toMatchObject({ banner: 0, menu: 0 });
  });
});

describe("the header avatar's first paint", () => {
  afterEach(() => forgetMyAvatar());

  /** Opens the frame; each look its avatar had, in order: a color, "neutral", or "none" (the brand color). */
  const looksOnOpen = async (api?: Parameters<typeof open>[1]) => {
    const looks: string[] = [];
    const seen = new MutationObserver(() => {
      const disc = document.querySelector<HTMLElement>('button[aria-haspopup] span[aria-hidden="true"]');
      if (!disc) return;
      const look = disc.dataset.avatarColor ?? ("avatarNeutral" in disc.dataset ? "neutral" : "none");
      if (looks.at(-1) !== look) looks.push(look);
    });
    seen.observe(document.body, { childList: true, subtree: true, attributes: true });
    await open(true, api);
    await expect.poll(() => document.querySelector("[data-avatar-color]")).not.toBeNull();
    seen.disconnect();
    return looks;
  };

  test("neutral until the group's members are read, then your color there; the next open starts on that color", async () => {
    const first = await looksOnOpen();
    const color = first.at(-1);
    expect(first).toEqual(["neutral", color]);
    await cleanup();
    expect(await looksOnOpen()).toEqual([color]);
  });

  test("with an icon and no color chosen, neutral too until they're read", async () => {
    const setAvatar = { "me.setAvatar": (avatar: unknown) => ({ avatar }) };
    await open(true, setAvatar);
    expect(await saveMyAvatar(TEST_USER.id, { color: null, icon: "bird" })).toBe("saved");
    await cleanup();
    // The choice is on this device, the group's color isn't: a first open in the group.
    for (const key of Object.keys(localStorage))
      if (key.startsWith("caretook:avatar-default:")) localStorage.removeItem(key);
    const looks = await looksOnOpen(setAvatar);
    expect(looks).not.toContain("none");
    expect(document.querySelector("[data-avatar-icon=bird]")).not.toBeNull();
  });
});

describe("the account menu across a navigation", () => {
  /** A server error, as the API sends one: the choice stays pending. */
  const serverError = () =>
    Response.json(
      { json: { defined: false, code: "INTERNAL_SERVER_ERROR", status: 500, message: "Fictional outage" } },
      { status: 500 },
    );
  const avatar = () => document.querySelector("[data-avatar-color]");

  test("renders it 0 times and sends nothing; the avatar still follows the member's choice", async () => {
    const calls = apiCalls();
    const { d } = await open(true, calls.record({ "me.setAvatar": serverError }));
    expect(await saveMyAvatar(TEST_USER.id, { color: "jade", icon: null })).toBe("pending");
    await expect.poll(() => avatar()?.getAttribute("data-avatar-color")).toBe("jade");
    await d.settle();
    renders.menu = 0;

    await userEvent.click(page.getByRole("link", { name: "Fictional next page" }));
    await expect.poll(() => d.location()).toBe(appUrls.search(TEST_GROUP.id));
    await d.settle();
    expect(renders.menu).toBe(0);
    expect(calls.of("me.setAvatar")).toHaveLength(1);

    await saveMyAvatar(TEST_USER.id, { color: "rose", icon: null });
    await expect.poll(() => avatar()?.getAttribute("data-avatar-color")).toBe("rose");
  });
});

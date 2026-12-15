import type { FunctionComponent, MemoExoticComponent } from "react";

import { afterAll, describe, expect, test } from "vitest";
import { useLiveQuery, useSyncState } from "~/lib/sync";
import { renderWithDevice } from "../../../../test/device";
import { TEST_GROUP, TEST_RECIPIENT, TEST_USER } from "../../../../test/fixtures";
import { OfflineBanner } from "./OfflineBanner";
import { SyncIndicator } from "./SyncIndicator";
import { UserMenu } from "./UserMenu";

// The frame's sync dot, offline banner and account menu render again only
// when what they show changes. A frame stand-in renders them with the props
// the /app frame gives, and renders itself on every write to the entries (a
// live query), as the frame does on a page's write steps. Each is counted
// at its own render, through a counting wrapper put in its `memo` (and
// taken out after). In the real frame (`route.tsx`) a local write renders
// none of the frame itself (its live queries answer the same rows).

const renders = { frame: 0, sync: 0, banner: 0, menu: 0 };
const user = { ...TEST_USER };

/** Count `memoized`'s renders under `key`; returns the undoing. Fails on a component that isn't `memo`. */
const counted = <P extends object>(
  memoized: MemoExoticComponent<FunctionComponent<P>>,
  key: keyof typeof renders,
) => {
  const inner = (memoized as unknown as { type: FunctionComponent<P> }).type;
  if (typeof inner !== "function") throw new Error(`${key} isn't memoized`);
  (memoized as unknown as { type: FunctionComponent<P> }).type = (props: P) => {
    renders[key] += 1;
    return inner(props);
  };
  return () => void ((memoized as unknown as { type: FunctionComponent<P> }).type = inner);
};
const uncount = [
  counted(SyncIndicator, "sync"),
  counted(OfflineBanner, "banner"),
  counted(UserMenu as MemoExoticComponent<FunctionComponent<Parameters<typeof UserMenu>[0]>>, "menu"),
];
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
  renders.frame += 1;
  return (
    <>
      <p data-entries={count?.n ?? ""} />
      <Waiting />
      <SyncIndicator />
      <OfflineBanner />
      <UserMenu user={user} easy={null} severalGroups={false} />
    </>
  );
}

const open = async (connected: boolean) => {
  const d = await renderWithDevice({ element: <Frame />, connected });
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
    expect(renders.frame).toBeGreaterThan(0);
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

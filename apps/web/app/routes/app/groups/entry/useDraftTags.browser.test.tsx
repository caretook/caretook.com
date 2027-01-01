import type { HeldTag } from "~/lib/tags/heldTags";

import { useLayoutEffect } from "react";
import { expect, onTestFinished, test, vi } from "vitest";
import { clearToasts } from "~/components/ui";
import { renderWithDevice } from "../../../../../test/device";
import { fx, tag, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { storedTags } from "../../../../../test/heldTags";
import { useDraftTags } from "./useDraftTags";

// A draft's tags changed again after its entry is stored: what a failed write, a tag deleted elsewhere and a
// refused removal leave on the entry.

const NOTE = fx.note({ text: "Slept well" });
const URGENT = tag("Urgent");
const KNEE = tag("Knee");

let draft: ReturnType<typeof useDraftTags>;
function Page() {
  const now = useDraftTags(NOTE.id, TEST_GROUP.id);
  useLayoutEffect(() => {
    draft = now;
  });
  return <p>Page</p>;
}

/** The note stored with Urgent held on it and written. */
const openTagged = async () => {
  const device = await renderWithDevice({
    route: { path: "/app/groups/:groupId/page", module: { default: Page } },
    url: `/app/groups/${TEST_GROUP.id}/page`,
    role: "caretaker",
    fixtures: [NOTE, URGENT, KNEE],
  });
  onTestFinished(clearToasts);
  const on = async () => (await storedTags(device, "entry_id")).map((link) => link.split(": ")[1]);
  await hold({ id: URGENT.id });
  expect(await on()).toEqual(["Urgent"]);
  return { device, on };
};
const hold = (...tags: HeldTag[]) => {
  draft.hold(tags);
  return draft.put();
};
const told = () => [...document.querySelectorAll("[data-toast]")].map((one) => one.textContent);

test("a tag swapped for another stays on where that write fails", async () => {
  const { device, on } = await openTagged();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  onTestFinished(() => void vi.restoreAllMocks());
  vi.spyOn(device.db.drizzle, "transaction").mockRejectedValueOnce(new Error("made up"));
  await hold({ id: KNEE.id });
  expect(await on()).toEqual(["Urgent"]);
  await expect.poll(told).toHaveLength(1);
  // The next change is written over what stayed.
  await hold({ id: KNEE.id });
  expect(await on()).toEqual(["Knee"]);
});

test("a tag swapped for one that was deleted elsewhere comes off all the same", async () => {
  const { device, on } = await openTagged();
  await device.unsync([KNEE]);
  await hold({ id: KNEE.id });
  expect(await on()).toEqual([]);
});

test("a tag swapped for a new name that is refused comes off all the same, and the refusal is told", async () => {
  const { on } = await openTagged();
  await hold({ name: "x".repeat(500) });
  expect(await on()).toEqual([]);
  await expect.poll(told).toHaveLength(1);
});

test("a removal that is refused is told, and the tag stays", async () => {
  const { device, on } = await openTagged();
  const [me] = await device.query<{ id: string }>("SELECT id FROM care_group_member");
  await device.sync([fx.member({ id: me!.id, userId: TEST_USER.id, role: "viewer" })]);
  await hold();
  expect(await on()).toEqual(["Urgent"]);
  await expect.poll(told).toHaveLength(1);
});

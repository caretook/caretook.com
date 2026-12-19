import type { DeviceRoute } from "../../../../../../test/device";
import type { Fixtures, GroupRole } from "../../../../../../test/fixtures";

import { tags as words } from "@caretook/data/i18n";
import { recordTagId } from "@caretook/data/schema";
import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { QuickTags } from "~/components/tags";
import { clearRecentActions } from "~/lib/app-shell/recentActions";
import { renderWithDevice } from "../../../../../../test/device";
import { fx, hoursAgo, newId, recordTag, tag, TEST_GROUP, TEST_USER } from "../../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../../test/found";
import * as timeline from "../route";
import { SAM, TIMELINE_URL } from "../timelineWorld";
import * as passSheet from "./route";

// The Tags row on a round's sheet: the tags every dose carries, added to and
// taken off all of them at once. Offline throughout; every name is made up.

const ROUTES: DeviceRoute[] = [
  {
    path: "/app/groups/:groupId/timeline",
    module: timeline,
    children: [{ path: "/app/groups/:groupId/timeline/pass/:passLogId/edit", module: passSheet }],
  },
];
const LOG = newId();
const occurredAt = hoursAgo(1);
const round = (name: string, createdBy: string = TEST_USER.id) => {
  const medication = fx.medication({ name });
  const details = { medicationId: medication.id, status: "given", passLogId: LOG };
  const dose = fx.dose({
    medicationId: medication.id,
    occurredAt,
    createdBy,
    details: JSON.stringify(details),
  });
  return { medication, dose };
};
const A = round("Alba");
const B = round("Brio");
const URGENT = tag("Urgent");
const MORNING = tag("Morning");
const ONLY_A = recordTag(MORNING.id, A.dose.id);
const world = [A.medication, A.dose, B.medication, B.dose, URGENT, MORNING, ONLY_A];

const { chips, picker } = words.text;

const open = (fixtures: Fixtures = world) =>
  renderWithDevice({ route: ROUTES, url: `${TIMELINE_URL}/pass/${LOG}/edit`, fixtures });

const SHEET = () => document.querySelector<HTMLElement>('[data-sheet="panel"]');
const ROW = () => document.querySelector<HTMLElement>("[data-round-tags] [role=group]");
const chipNames = () =>
  [...(ROW()?.querySelectorAll("[data-tag-chip]") ?? [])].map((c) => c.textContent?.trim()).join(",");
const links = async (device: Awaited<ReturnType<typeof open>>) =>
  (await device.query<{ id: string }>("SELECT id FROM record_tag")).map((r) => r.id).sort();
const URGENT_LINKS = [A, B].map((of) => recordTagId(URGENT.id, of.dose.id));

afterEach(() => clearRecentActions());

describe("a round's Tags row", () => {
  test("shows only shared tags, tags and untags every dose, Undo puts each back, and closes unasked", async () => {
    const device = await open();
    await found(ROW);
    // A tag on one dose only isn't the round's.
    await expect.poll(() => ROW()?.textContent).toBe(`${chips.label}${chips.none}`);

    await userEvent.click(await found(() => ROW()?.querySelector<HTMLElement>("[data-quick-tag-add]")));
    await userEvent.click(page.getByRole("checkbox", { name: "Urgent" }));
    await device.settle();
    await userEvent.click(page.getByRole("button", { name: picker.done, exact: true }));
    await expect.poll(chipNames).toBe("Urgent");
    expect(await links(device)).toEqual([...URGENT_LINKS, ONLY_A.id].sort());

    await userEvent.click(page.getByRole("button", { name: "Remove tag Urgent" }));
    await device.settle();
    await expect.poll(chipNames).toBe("");
    expect(await links(device)).toEqual([ONLY_A.id]);

    const toast = page.getByRole("alertdialog", { name: "Removed tag: Urgent" });
    await userEvent.click(toast.getByRole("button", { name: "Undo" }));
    await device.settle();
    await expect.poll(chipNames).toBe("Urgent");
    expect(await links(device)).toEqual([...URGENT_LINKS, ONLY_A.id].sort());

    await userEvent.keyboard("{Escape}");
    await waitUntil(() => !SHEET(), "the sheet closed");
    expect(document.querySelector("dialog[open]")).toBeNull();
  });

  test("Undo passes over a dose that has gone, says so, and tags the rest", async () => {
    const device = await open([world, [A, B].map((of) => recordTag(URGENT.id, of.dose.id))]);
    await expect.poll(chipNames).toBe("Urgent");
    await userEvent.click(page.getByRole("button", { name: "Remove tag Urgent" }));
    await device.settle();
    const toast = page.getByRole("alertdialog", { name: "Removed tag: Urgent" });
    await expect.element(toast).toBeVisible();

    // The first dose goes, as another device's delete would take it.
    await device.unsync([A.dose]);
    await userEvent.click(toast.getByRole("button", { name: "Undo" }));
    await expect.element(page.getByRole("alertdialog", { name: /That record is gone/ })).toBeVisible();
    await device.settle();
    expect(await links(device)).toContain(URGENT_LINKS[1]);
    expect(await links(device)).not.toContain(URGENT_LINKS[0]);
  });
});

describe("who can't tag", () => {
  const records = [
    { id: A.dose.id, createdBy: TEST_USER.id },
    { id: B.dose.id, createdBy: SAM.id },
  ];
  const shared = [A, B].map((of) => recordTag(URGENT.id, of.dose.id));

  test.each<[GroupRole, Fixtures, string]>([
    ["viewer", [], `${chips.label}${chips.none}`],
    // An Easy helper, on a round holding another's dose.
    ["easy_helper", shared, `${chips.label}Urgent`],
  ])("%s sees the title and the tags, with no control", async (role, tagged, says) => {
    await renderWithDevice({
      element: (
        <div data-round-tags="">
          <QuickTags look="row" target="entry" recordId={records} label="Round" max={null} />
        </div>
      ),
      url: `/app/groups/${TEST_GROUP.id}/timeline`,
      role,
      fixtures: [SAM, A.medication, A.dose, B.medication, B.dose, URGENT, tagged],
    });
    await expect.poll(() => ROW()?.textContent).toBe(says);
    expect(ROW()?.querySelector("button, input")).toBeNull();
  });
});

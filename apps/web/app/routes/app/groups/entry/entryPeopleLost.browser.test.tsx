import type { EntryMemberRole } from "@caretook/data/schema";
import type { Device } from "../../../../../test/device";
import type { Fixtures, GroupRole } from "../../../../../test/fixtures";

import { entryMembers as words } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { EntryPeople } from "~/components/members/people";
import { renderWithDevice } from "../../../../../test/device";
import { entryMember, fx, hoursAgo, newId, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import * as entryRoute from "./route";

// The people on an entry (`EntryPeople`) as a role change takes their controls
// away. The inline control (the edit sheets): the role back, Add and each ×
// are there, with nothing open and who was picked still on it; a question open
// at the time (removing a former member) closes and removes nobody. The page's
// summary: the names stay as they are, and one's own claim keeps its ×. Every
// name is made up.

const ROSA = fx.user({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a51", name: "Rosa Delgado" });
const VISIT = fx.event({ title: "Heart check", occurredAt: hoursAgo(-24) });
const VITAL = fx.vital({ occurredAt: hoursAgo(1) });
const ME = fx.member({ userId: TEST_USER.id, role: "caretaker" });
const me = (role: GroupRole) => ({ ...ME, row: { ...ME.row, role } });
const FORMER = entryMember(VITAL.id, "with", { userId: newId() });
const ENTRY = { id: VITAL.id, kind: "vital", details: null, createdBy: TEST_USER.id };

const { roles, person, add, remove } = words.text;
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");

const REGION = () => document.querySelector<HTMLElement>("[data-entry-people]");
const ADD = () => REGION()?.querySelector<HTMLButtonElement>("[data-add-person]") ?? null;
const CHOICE = () => REGION()?.querySelector<HTMLElement>(`ul[aria-label="${add.roles}"]`) ?? null;
const PICKER = () => REGION()?.querySelector<HTMLInputElement>("[data-person-picker] input") ?? null;
const CHANGE = () => REGION()?.querySelector<HTMLButtonElement>("[data-change-person]") ?? null;
const DIALOG = () => REGION()?.querySelector<HTMLDialogElement>("dialog[open]") ?? null;
const REMOVE = () =>
  REGION()?.querySelector<HTMLButtonElement>(
    `button[aria-label="${fill(remove.label, { name: person.former, role: roles.with })}"]`,
  ) ?? null;
const people = () =>
  [...document.querySelectorAll<HTMLElement>("[data-entry-people] [data-people-role]")].map(
    (group) => group.dataset.peopleRole,
  );
const focused = (el: () => Element | null) => !!el() && document.activeElement === el();

const become = async (device: Device, role: GroupRole) => {
  await device.sync(me(role));
  await device.settle();
};
const openVital = (...fixtures: Fixtures[]) =>
  renderWithDevice({
    route: {
      path: "/app/groups/:groupId/timeline/vital",
      module: { default: () => <EntryPeople entry={ENTRY} /> },
    },
    url: `/app/groups/${TEST_GROUP.id}/timeline/vital`,
    role: null,
    fixtures: [me("caretaker"), ROSA, fx.member({ userId: ROSA.id }), VITAL, fixtures],
  });
const open = async () => {
  const device = await openVital(FORMER);
  await expect.poll(people).toEqual(["measured", "with"]);
  return device;
};
const openChoice = async () => {
  await userEvent.click(await found(ADD));
  await found(CHOICE);
};
const openPicker = async (role: EntryMemberRole = "assisted") => {
  await openChoice();
  await userEvent.click(
    page
      .getByRole("list", { name: add.roles, exact: true })
      .getByRole("button", { name: roles[role], exact: true }),
  );
  await waitUntil(() => focused(PICKER), "the picker, focused");
};
const openMeasured = async () => {
  await userEvent.click(await found(CHANGE));
  await waitUntil(() => focused(PICKER), "the picker, focused");
  await userEvent.keyboard("ros");
};
const askRemove = async () => {
  await userEvent.click(await found(REMOVE));
  await found(DIALOG);
};
/** Shown closed, as it was before anything was opened. */
const isClosed = () => {
  expect(CHOICE()).toBeNull();
  expect(PICKER()).toBeNull();
  expect(ADD()?.getAttribute("aria-expanded")).toBe("false");
  expect(focused(ADD)).toBe(false);
};
const links = (device: Device) => device.query("SELECT id FROM timeline_entry_member ORDER BY id");

describe("the inline control, open as the role changes", () => {
  for (const role of ["viewer", "easy_helper"] as const) {
    test(`made ${role} and back: the picker is closed, the people kept, and it opens again empty`, async () => {
      const device = await open();
      await openPicker();
      await userEvent.keyboard("ros");
      await become(device, role);
      await expect.poll(ADD).toBeNull();
      expect(PICKER()).toBeNull();

      await become(device, "caretaker");
      await found(ADD);
      isClosed();
      expect(people()).toEqual(["measured", "with"]);

      await openPicker();
      expect(PICKER()?.value).toBe("");
      await userEvent.keyboard("ros");
      await userEvent.click(page.getByRole("option", { name: "Rosa Delgado", exact: true }));
      await expect.poll(people).toContain("assisted");
      await expect.poll(() => focused(ADD)).toBe(true);
    });
  }

  // The same gate closes all three: the roles are the picker's above.
  test(`made a viewer and back: the role choice is closed`, async () => {
    const device = await open();
    await openChoice();
    await become(device, "viewer");
    await expect.poll(CHOICE).toBeNull();
    await become(device, "caretaker");
    await found(ADD);
    isClosed();
    await openChoice();
  });

  test(`made a viewer while asked about removing: it closes, removes nobody, and can ask again`, async () => {
    const device = await open();
    const before = await links(device);
    await askRemove();
    await become(device, "viewer");
    await expect.poll(DIALOG).toBeNull();
    await become(device, "caretaker");
    await found(REMOVE);
    expect(DIALOG()).toBeNull();
    expect(await links(device)).toEqual(before);
    expect(await device.queued()).toEqual([]);

    await askRemove();
    await userEvent.click(page.getByRole("dialog").getByRole("button", { name: remove.confirm }));
    await expect.poll(people).toEqual(["measured"]);
  });

  test("another writer's role: the picker stays open with what was typed, and so does the question", async () => {
    const device = await open();
    await openPicker();
    await userEvent.keyboard("ros");
    await become(device, "admin");
    expect(PICKER()?.value).toBe("ros");
    expect(focused(PICKER)).toBe(true);

    await userEvent.keyboard("{Escape}");
    if (PICKER()) await userEvent.keyboard("{Escape}");
    await askRemove();
    await become(device, "caretaker");
    expect(DIALOG()).not.toBeNull();
  });
});

test("Gave and Measured: the role back, the picker is closed", async () => {
  const device = await openVital();
  await openMeasured();
  await become(device, "viewer");
  await expect.poll(PICKER).toBeNull();
  await become(device, "caretaker");
  await found(CHANGE);
  isClosed();
  expect(focused(CHANGE)).toBe(false);
  await userEvent.click(await found(CHANGE));
  expect(PICKER()?.value).toBe("");
});

describe("the page's summary", () => {
  const chips = () => [...document.querySelectorAll<HTMLElement>("[data-entry-people] [data-chip]")];
  const removable = () =>
    chips()
      .filter((chip) => chip.querySelector("button"))
      .map((chip) => chip.dataset.chip);

  for (const role of ["viewer", "easy_helper"] as const)
    test(`made ${role} and back: the same names, × on one's own claim alone, and no Add`, async () => {
      const claimed = entryMember(VISIT.id, "driver", { userId: TEST_USER.id }, { claimed: 1 });
      const device = await renderWithDevice({
        route: { path: "/app/groups/:groupId/entries/:entryId", module: entryRoute },
        url: `/app/groups/${TEST_GROUP.id}/entries/${VISIT.id}`,
        role: null,
        fixtures: [
          me("caretaker"),
          ROSA,
          fx.member({ userId: ROSA.id }),
          VISIT,
          entryMember(VISIT.id, "going", { userId: ROSA.id }),
          claimed,
        ],
      });
      for (const now of ["caretaker", role, "caretaker"] as const) {
        await become(device, now);
        await expect.poll(people).toEqual(["going", "driver"]);
        await expect.poll(removable).toEqual([claimed.id]);
        expect(ADD()).toBeNull();
      }
    });
});

import type { EntryMemberRole } from "@caretook/data/schema";
import type { Device, RouteModule } from "../../../../../../test/device";
import type { Fixtures, GroupRole } from "../../../../../../test/fixtures";
import type { EntryPageData } from "../loadEntry";

import { entryMembers as words } from "@caretook/data/i18n";
import { entryMemberId, entryNeedId } from "@caretook/data/schema";
import { beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearToasts } from "~/components/ui";
import { renderWithDevice } from "../../../../../../test/device";
import {
  entryMember,
  entryNeed,
  fx,
  hoursAgo,
  newId,
  TEST_GROUP,
  TEST_USER,
} from "../../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../../test/found";
import * as entryRoute from "../route";
import { useLiveEntry } from "../useLiveEntry";
import { RolesNeeded } from "./RolesNeeded";

// The roles an event needs, as a panel of its own around the entry's live
// state: marking and unmarking, filling one on the spot, taking someone out of
// one role with Undo, what asks first, focus, a draft, and who sees it. The
// device is offline throughout. Every name is made up.

const ROSA = fx.user({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a61", name: "Rosa Delgado" });
const ME = fx.member({ userId: TEST_USER.id, role: "caretaker" });
const me = (role: GroupRole) => ({ ...ME, row: { ...ME.row, role } });
const VISIT = fx.event({ title: "Heart check", occurredAt: hoursAgo(-24) });
const DRIVER_ID = entryNeedId(VISIT.id, "driver");
const NEEDS_DRIVER = entryNeed(VISIT.id, "driver");
const DRIVING = entryMember(VISIT.id, "driver", { userId: ROSA.id });
const GOING = entryMember(VISIT.id, "going", { userId: ROSA.id });
const MAY = entryMember(VISIT.id, "driver", { name: "Aunt May" });
const FORMER = entryMember(VISIT.id, "driver", { userId: newId() });

const { roles, person, add, need, remove, sheet } = words.text;
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");

function Panel({ loaderData, params }: { loaderData: EntryPageData; params: { groupId: string } }) {
  const { entry, ensureStored } = useLiveEntry(loaderData, params.groupId);
  return (
    <main>
      <RolesNeeded
        entry={{ id: entry.id, kind: entry.kind, createdBy: entry.createdBy }}
        ensureStored={refuseSave ? () => Promise.resolve(false) : ensureStored}
      />
    </main>
  );
}
let refuseSave = false;
const module: RouteModule = {
  default: Panel,
  clientLoader: entryRoute.clientLoader,
  shouldRevalidate: entryRoute.shouldRevalidate,
};

const PANEL = () => document.querySelector<HTMLElement>("[data-roles-needed]");
const inRow = (role: EntryMemberRole, selector: string) =>
  PANEL()?.querySelector<HTMLElement>(`[data-need-role=${role}] ${selector}`) ?? null;
const BOX = (role: EntryMemberRole) => () => inRow(role, "input[type=checkbox]") as HTMLInputElement | null;
const FILL = (role: EntryMemberRole) => () => inRow(role, "[data-fill-need]");
const INPUT = (role: EntryMemberRole) => () =>
  inRow(role, "[data-person-picker] input") as HTMLInputElement | null;
const REMOVE = (role: EntryMemberRole, name: string) => () =>
  inRow(role, `button[aria-label="${fill(remove.label, { name, role: roles[role] })}"]`);
const DIALOG = () => PANEL()?.querySelector<HTMLDialogElement>("dialog[open]") ?? null;
const TOAST = () => document.querySelector<HTMLElement>("[data-person-removed]");
/** The ticked roles, each with the names in it, and whether it has "Fill it". */
const ticked = () =>
  [...(PANEL()?.querySelectorAll<HTMLElement>("[data-need-role]") ?? [])]
    .filter((row) => row.querySelector<HTMLInputElement>("input[type=checkbox]")?.checked)
    .map((row) => [
      row.dataset.needRole,
      [...row.querySelectorAll("[data-chip] > span:not(.inline-flex)")].map((el) => el.textContent),
      !!row.querySelector("[data-fill-need]"),
    ]);
const shows = (...want: [EntryMemberRole, string[], boolean][]) => expect.poll(ticked).toEqual(want);
const focusedOn = (el: () => Element | null) =>
  expect.poll(() => !!el() && document.activeElement === el()).toBe(true);
const tick = async (role: EntryMemberRole) => userEvent.click(await found(BOX(role)));
const openPicker = async (role: EntryMemberRole) => {
  await userEvent.click(await found(FILL(role)));
  await waitUntil(() => !!INPUT(role)() && document.activeElement === INPUT(role)(), "the picker, focused");
};
const option = (name: string) => page.getByRole("option", { name, exact: true });
const undo = async (name: string) => {
  const toast = page.getByRole("alertdialog", { name: fill(remove.removed, { name }) });
  await userEvent.click(toast.getByRole("button", { name: "Undo" }));
};

const mount = (path: string, fixtures: Fixtures, role: GroupRole = "caretaker") =>
  renderWithDevice({
    route: { path: "/app/groups/:groupId/entries/:entryId", module },
    url: `/app/groups/${TEST_GROUP.id}/entries/${path}`,
    role: null,
    fixtures: [me(role), ROSA, fx.member({ userId: ROSA.id }), VISIT, fixtures],
  });
const open = (...fixtures: Fixtures[]) => mount(VISIT.id, fixtures);
const openDraft = () =>
  mount(`new?kind=event&at=${encodeURIComponent(new Date(Date.now() + 48 * 3_600_000).toISOString())}`, []);
const become = async (device: Device, role: GroupRole) => {
  await device.sync(me(role));
  await device.settle();
};
const needIds = async (device: Device) =>
  (await device.query<{ id: string }>("SELECT id FROM timeline_entry_need ORDER BY id")).map((r) => r.id);
const people = (device: Device) =>
  device.query<{ id: string; role: string; user_id: string | null; name: string | null }>(
    "SELECT id, role, user_id, name, claimed FROM timeline_entry_member ORDER BY id",
  );

beforeEach(() => {
  clearToasts();
  refuseSave = false;
});

describe("marking", () => {
  test("a row per role offered, none ticked, and nothing written", async () => {
    const device = await open();
    await found(PANEL);
    const offered = [...(PANEL()?.querySelectorAll<HTMLElement>("[data-need-role]") ?? [])];
    expect(offered.map((row) => row.dataset.needRole)).toEqual(["going", "driver", "phoneSupport"]);
    expect(ticked()).toEqual([]);
    expect(await device.queued()).toEqual([]);
  });

  test("ticking marks the need and unticking unmarks it, by tap and by keyboard, focus kept", async () => {
    const device = await open();
    await tick("driver");
    await shows(["driver", [], true]);
    expect(await needIds(device)).toEqual([DRIVER_ID]);
    await userEvent.keyboard(" ");
    await shows();
    expect(await needIds(device)).toEqual([]);
    await focusedOn(BOX("driver"));
  });

  test("marking and unmarking leave whoever is in the role", async () => {
    const device = await open(DRIVING);
    const before = await people(device);
    await tick("driver");
    await shows(["driver", ["Rosa Delgado"], false]);
    await tick("driver");
    await shows();
    expect(await needIds(device)).toEqual([]);
    expect(await people(device)).toEqual(before);
  });

  test("a need for With shows as Going, and unticking it takes both away", async () => {
    const device = await open(entryNeed(VISIT.id, "with"), NEEDS_DRIVER);
    await shows(["going", [], true], ["driver", [], true]);
    await device.sync([entryNeed(VISIT.id, "going")]);
    await device.settle();
    await tick("going");
    await shows(["driver", [], true]);
    expect(await needIds(device)).toEqual([DRIVER_ID]);
  });
});

describe("filling it", () => {
  test("with a member: their chip shows, and focus goes to its ×", async () => {
    const device = await open(NEEDS_DRIVER);
    await openPicker("driver");
    await userEvent.click(option("Rosa Delgado"));
    await shows(["driver", ["Rosa Delgado"], false]);
    expect(await people(device)).toMatchObject([
      { id: entryMemberId(VISIT.id, "driver", ROSA.id), role: "driver", user_id: ROSA.id },
    ]);
    await focusedOn(REMOVE("driver", "Rosa Delgado"));
  });

  test("with a typed name", async () => {
    const device = await open(NEEDS_DRIVER);
    await openPicker("driver");
    await userEvent.keyboard("Ivo Marsh");
    await userEvent.click(option(fill(add.typed, { name: "Ivo Marsh" })));
    await shows(["driver", ["Ivo Marsh"], false]);
    expect(await people(device)).toMatchObject([{ role: "driver", user_id: null, name: "Ivo Marsh" }]);
    await focusedOn(REMOVE("driver", "Ivo Marsh"));
  });

  test("a need for With is filled as Going", async () => {
    const device = await open(entryNeed(VISIT.id, "with"));
    await openPicker("going");
    await userEvent.click(option("Rosa Delgado"));
    await shows(["going", ["Rosa Delgado"], false]);
    expect(await people(device)).toMatchObject([{ role: "going" }]);
  });

  test("Escape in the picker closes it, and focus goes back to Fill it", async () => {
    const device = await open(NEEDS_DRIVER);
    await openPicker("driver");
    // The first closes the list, the second the picker.
    await expect.element(option("Rosa Delgado")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(option("Rosa Delgado")).not.toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await expect.poll(INPUT("driver")).toBeNull();
    await focusedOn(FILL("driver"));
    expect(await device.queued()).toEqual([]);
  });

  test("a former member doesn't fill it", async () => {
    await open(NEEDS_DRIVER, FORMER);
    await shows(["driver", [person.former], true]);
    await openPicker("driver");
    await userEvent.click(option("Rosa Delgado"));
    await expect.poll(FILL("driver")).toBeNull();
    await focusedOn(REMOVE("driver", "Rosa Delgado"));
  });

  test("unmarked on another device while picking: marked again, the picker is closed", async () => {
    const device = await open(NEEDS_DRIVER);
    await openPicker("driver");
    await device.unsync([NEEDS_DRIVER]);
    await shows();
    await device.sync([NEEDS_DRIVER]);
    await shows(["driver", [], true]);
    expect(INPUT("driver")()).toBeNull();
  });
});

describe("taking someone out", () => {
  test("of that role only, and Undo puts them back as they were", async () => {
    const claimed = { ...DRIVING, row: { ...DRIVING.row, claimed: 1 } };
    const device = await open(NEEDS_DRIVER, claimed, GOING);
    await shows(["driver", ["Rosa Delgado"], false]);
    const before = await people(device);
    await userEvent.click(await found(REMOVE("driver", "Rosa Delgado")));
    await shows(["driver", [], true]);
    expect(await people(device)).toMatchObject([{ id: GOING.id }]);
    expect(await needIds(device)).toEqual([DRIVER_ID]);
    await focusedOn(FILL("driver"));
    await undo("Rosa Delgado");
    await shows(["driver", ["Rosa Delgado"], false]);
    expect(await people(device)).toEqual(before);
  });

  test("of Going takes their With row too, and Undo puts both back", async () => {
    const device = await open(
      entryNeed(VISIT.id, "going"),
      GOING,
      entryMember(VISIT.id, "with", { userId: ROSA.id }),
    );
    await shows(["going", ["Rosa Delgado"], false]);
    const before = await people(device);
    await userEvent.click(await found(REMOVE("going", "Rosa Delgado")));
    await shows(["going", [], true]);
    expect(await people(device)).toEqual([]);
    await undo("Rosa Delgado");
    await shows(["going", ["Rosa Delgado"], false]);
    expect(await people(device)).toEqual(before);
  });

  test("one of two: the other fills it, and focus goes to their ×", async () => {
    await open(NEEDS_DRIVER, DRIVING, MAY);
    await userEvent.click(await found(REMOVE("driver", "Rosa Delgado")));
    await shows(["driver", ["Aunt May"], false]);
    await focusedOn(REMOVE("driver", "Aunt May"));
  });

  test("a former member asks first, and then has no Undo", async () => {
    const device = await open(NEEDS_DRIVER, FORMER);
    await userEvent.click(await found(REMOVE("driver", person.former)));
    const dialog = await found(DIALOG);
    expect(dialog.textContent).toContain(
      fill(remove.confirmTitle, { name: person.former, role: roles.driver }),
    );
    await userEvent.keyboard("{Escape}");
    await expect.poll(DIALOG).toBeNull();
    expect(await device.queued()).toEqual([]);

    await userEvent.click(await found(REMOVE("driver", person.former)));
    await found(DIALOG);
    await userEvent.click(
      page.getByRole("dialog").getByRole("button", { name: remove.confirm, exact: true }),
    );
    await shows(["driver", [], true]);
    expect((await found(TOAST)).querySelector("[data-toast-action]")).toBeNull();
    expect(await people(device)).toEqual([]);
    await focusedOn(FILL("driver"));
  });
});

describe("a draft", () => {
  test("ticking saves it first", async () => {
    const device = await openDraft();
    await found(PANEL);
    expect(await device.queued()).toEqual([]);
    await tick("driver");
    await shows(["driver", [], true]);
    const order = (await device.queued()).map((w) => w.type);
    expect(order.indexOf("timeline_entry")).toBeGreaterThanOrEqual(0);
    expect(order.indexOf("timeline_entry")).toBeLessThan(order.indexOf("timeline_entry_need"));
  });

  test("that can't be saved: nothing is marked, and it says so", async () => {
    refuseSave = true;
    const device = await openDraft();
    await tick("driver");
    await expect.poll(() => PANEL()?.querySelector("[role=alert]")?.textContent).toContain(need.notSaved);
    expect(ticked()).toEqual([]);
    expect(await device.queued()).toEqual([]);
  });

  test("filling one saves it first too: refused, nobody is put in it, and it says so", async () => {
    refuseSave = true;
    const device = await open(NEEDS_DRIVER);
    await openPicker("driver");
    await userEvent.click(option("Rosa Delgado"));
    await expect.poll(() => PANEL()?.querySelector("[role=alert]")?.textContent).toContain(add.notSaved);
    expect(await people(device)).toEqual([]);
    await focusedOn(FILL("driver"));
  });
});

describe("who sees it", () => {
  for (const role of ["viewer", "easy_helper", "easy_viewer"] as const)
    test(`${role}: nothing of it`, async () => {
      await mount(VISIT.id, [NEEDS_DRIVER, DRIVING], role);
      await found(() => document.querySelector("main"));
      expect(PANEL()).toBeNull();
    });

  test("the writer role lost while picking: the role back, the picker is closed", async () => {
    const device = await open(NEEDS_DRIVER);
    await openPicker("driver");
    await become(device, "viewer");
    await expect.poll(PANEL).toBeNull();
    await become(device, "caretaker");
    await shows(["driver", [], true]);
    expect(INPUT("driver")()).toBeNull();
  });

  test("the list and Fill it are named", async () => {
    await open(NEEDS_DRIVER);
    await expect.element(page.getByRole("list", { name: sheet.needs.title })).toBeVisible();
    const name = fill(sheet.needs.fillLabel, { role: roles.driver });
    await expect.element(page.getByRole("button", { name, exact: true })).toBeVisible();
  });
});

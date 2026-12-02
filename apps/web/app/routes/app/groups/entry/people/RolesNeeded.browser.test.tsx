import type { EntryRole } from "@caretook/data/domain";
import type { EntryOfPeople } from "~/components/members/people/useEntryPeople";
import type { Device, RouteModule } from "../../../../../../test/device";
import type { Fixtures, GroupRole } from "../../../../../../test/fixtures";
import type { EntryPageData } from "../loadEntry";

import { customRole } from "@caretook/data/domain";
import { entryMembers as words } from "@caretook/data/i18n";
import { builtInRoleRowId, entryMemberId, entryNeedId } from "@caretook/data/schema";
import { useState } from "react";
import { beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearToasts } from "~/components/ui";
import { renderWithDevice } from "../../../../../../test/device";
import {
  entryMember,
  entryNeed,
  fx,
  groupRole,
  hoursAgo,
  newId,
  TEST_GROUP,
  TEST_USER,
} from "../../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../../test/found";
import * as entryRoute from "../route";
import { useLiveEntry } from "../useLiveEntry";
import { PeopleSheet } from "./PeopleSheet";
import { RolesNeeded } from "./RolesNeeded";

// The roles an event needs, as a panel of its own around the entry's live
// state: marking and unmarking, filling one on the spot, taking someone out of
// one role with Undo, what asks first, focus, a draft, who sees it, the
// group's own roles and naming a new one. The device is offline throughout.
// Every name is made up.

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
const INTERPRETER = groupRole("Interpreter");
const SITTER = groupRole("Night sitter");
const AS_INTERPRETER = customRole(INTERPRETER.id);
const AS_SITTER = customRole(SITTER.id);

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
const inRow = (role: EntryRole, selector: string) =>
  PANEL()?.querySelector<HTMLElement>(`[data-need-role="${role}"] ${selector}`) ?? null;
const BOX = (role: EntryRole) => () => inRow(role, "input[type=checkbox]") as HTMLInputElement | null;
const FILL = (role: EntryRole) => () => inRow(role, "[data-fill-need]");
const INPUT = (role: EntryRole) => () => inRow(role, "[data-person-picker] input") as HTMLInputElement | null;
const REMOVE =
  (role: EntryRole, name: string, roleName: string = roles[role as keyof typeof roles]) =>
  () =>
    inRow(role, `button[aria-label="${fill(remove.label, { name, role: roleName })}"]`);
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
const shows = (...want: [EntryRole, string[], boolean][]) => expect.poll(ticked).toEqual(want);
const focusedOn = (el: () => Element | null) =>
  expect.poll(() => !!el() && document.activeElement === el()).toBe(true);
const tick = async (role: EntryRole) => userEvent.click(await found(BOX(role)));
const openPicker = async (role: EntryRole) => {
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

const rowRoles = () =>
  [...(PANEL()?.querySelectorAll<HTMLElement>("[data-need-role]") ?? [])].map((row) => [
    row.dataset.needRole,
    row.querySelector("label")?.textContent,
  ]);
const groupRoles = async (device: Device) =>
  (await device.query<{ id: string; name: string }>("SELECT id, name FROM group_role ORDER BY name")).map(
    ({ id, name }) => [id, name],
  );
/** The roles and needs written, in order. */
const writes = async (device: Device) =>
  (await device.queued())
    .filter(({ type }) => type === "group_role" || type === "timeline_entry_need")
    .map(({ type, id }) => [type, id]);
const needOf = (role: EntryRole) => entryNeedId(VISIT.id, role);

describe("the group's own roles", () => {
  test("one is a row after the built-ins, ticked and unticked, and the row stays", async () => {
    const device = await open(INTERPRETER);
    await expect.poll(rowRoles).toEqual([
      ["going", roles.going],
      ["driver", roles.driver],
      ["phoneSupport", roles.phoneSupport],
      [AS_INTERPRETER, "Interpreter"],
    ]);
    await tick(AS_INTERPRETER);
    await shows([AS_INTERPRETER, [], true]);
    expect(await needIds(device)).toEqual([needOf(AS_INTERPRETER)]);
    await tick(AS_INTERPRETER);
    await shows();
    expect(await needIds(device)).toEqual([]);
    expect(rowRoles()).toContainEqual([AS_INTERPRETER, "Interpreter"]);
  });

  test("one is filled, and emptied with Undo", async () => {
    const device = await open(INTERPRETER, entryNeed(VISIT.id, AS_INTERPRETER));
    await openPicker(AS_INTERPRETER);
    await userEvent.click(option("Rosa Delgado"));
    await shows([AS_INTERPRETER, ["Rosa Delgado"], false]);
    expect(await people(device)).toMatchObject([{ role: AS_INTERPRETER, user_id: ROSA.id }]);
    await userEvent.click(await found(REMOVE(AS_INTERPRETER, "Rosa Delgado", "Interpreter")));
    await shows([AS_INTERPRETER, [], true]);
    expect(await people(device)).toEqual([]);
    await undo("Rosa Delgado");
    await shows([AS_INTERPRETER, ["Rosa Delgado"], false]);
  });

  test("one needed with no row on the device is a row as Role, and can be unticked", async () => {
    const device = await open(entryNeed(VISIT.id, AS_SITTER));
    await shows([AS_SITTER, [], true]);
    expect(rowRoles()).toContainEqual([AS_SITTER, roles.unknown]);
    await tick(AS_SITTER);
    await shows();
    expect(await needIds(device)).toEqual([]);
  });
});

const HIDDEN_DRIVER = groupRole("Driver", {
  id: builtInRoleRowId(TEST_GROUP.id, "driver"),
  builtin: "driver",
  hidden: 1,
});
const HIDDEN_INTERPRETER = groupRole("Interpreter", { hidden: 1 });

describe("a hidden role", () => {
  test("neither held nor needed: no row", async () => {
    await open(HIDDEN_DRIVER, HIDDEN_INTERPRETER);
    await expect.poll(rowRoles).toEqual([
      ["going", roles.going],
      ["phoneSupport", roles.phoneSupport],
    ]);
  });

  test("held but not needed: a row with its checkbox, and ticking it marks the need", async () => {
    const device = await open(HIDDEN_DRIVER, DRIVING);
    await found(BOX("driver"));
    expect(ticked()).toEqual([]);
    await tick("driver");
    await shows(["driver", ["Rosa Delgado"], false]);
    expect(await needIds(device)).toEqual([DRIVER_ID]);
  });

  test("one of the group's, held: a row with its checkbox", async () => {
    await open(
      HIDDEN_INTERPRETER,
      entryMember(VISIT.id, customRole(HIDDEN_INTERPRETER.id), { name: "Aunt May" }),
    );
    await expect.poll(rowRoles).toContainEqual([customRole(HIDDEN_INTERPRETER.id), "Interpreter"]);
    expect(BOX(customRole(HIDDEN_INTERPRETER.id))()?.checked).toBe(false);
  });

  test("needed and held: unticking keeps the row, and whoever is in it", async () => {
    const device = await open(HIDDEN_DRIVER, NEEDS_DRIVER, DRIVING);
    await shows(["driver", ["Rosa Delgado"], false]);
    const before = await people(device);
    await tick("driver");
    await shows();
    expect(await needIds(device)).toEqual([]);
    expect(BOX("driver")()?.checked).toBe(false);
    expect(await people(device)).toEqual(before);
  });

  test("needed but not held: unticking takes its row away", async () => {
    await open(HIDDEN_DRIVER, NEEDS_DRIVER);
    await shows(["driver", [], true]);
    await tick("driver");
    await expect.poll(BOX("driver")).toBeNull();
  });
});

const FORM = () => document.querySelector<HTMLFormElement>("[data-new-role]");
const PILL = () => PANEL()?.querySelector<HTMLElement>("[data-new-role-button]") ?? null;
const NAME = () => FORM()?.querySelector<HTMLInputElement>("input") ?? null;
const ADD_ROLE = () => FORM()?.querySelector<HTMLButtonElement>('button[type="submit"]') ?? null;

/** Opens New role, types a name and presses Add role. */
const name = async (typed: string) => {
  await userEvent.click(await found(PILL));
  await userEvent.fill(await found(NAME), typed);
  await userEvent.click(await found(ADD_ROLE));
};

/** The sheet, with its Roles needed tab, and what opens it. */
function SheetPage() {
  const [isOpen, setOpen] = useState(false);
  const [onClose] = useState(() => () => setOpen(false));
  const entry: EntryOfPeople = { id: VISIT.id, kind: "event", createdBy: TEST_USER.id };
  return (
    <main>
      <button type="button" data-open="" onClick={() => setOpen(true)}>
        {sheet.list.title}
      </button>
      <PeopleSheet
        isOpen={isOpen}
        onClose={onClose}
        entry={entry}
        ensureStored={() => Promise.resolve(true)}
        pending={{ ids: [], onDrop: () => {}, onRestore: () => Promise.resolve({ ok: true } as const) }}
        needs
      />
    </main>
  );
}

describe("New role", () => {
  test("opens the form in the list's place, focused; Back writes nothing and focus is on the pill", async () => {
    const device = await open();
    await userEvent.click(await found(PILL));
    await focusedOn(NAME);
    expect(PANEL()?.querySelector("ul")?.closest("[hidden]")).not.toBeNull();
    await userEvent.fill(await found(NAME), "Night sitter");
    await userEvent.click(page.getByRole("button", { name: sheet.roles.back, exact: true }));
    await focusedOn(PILL);
    expect(FORM()).toBeNull();
    expect(BOX(AS_SITTER)()).toBeNull();
    expect(await device.queued()).toEqual([]);
  });

  test("Add role stores the role, then ticks its need, and focus is on it", async () => {
    const device = await open();
    await name("  night   Sitter ");
    await shows([AS_SITTER, [], true]);
    await focusedOn(BOX(AS_SITTER));
    expect(FORM()).toBeNull();
    expect(rowRoles()).toContainEqual([AS_SITTER, "night Sitter"]);
    expect(await groupRoles(device)).toEqual([[SITTER.id, "night Sitter"]]);
    expect(await writes(device)).toEqual([
      ["group_role", SITTER.id],
      ["timeline_entry_need", needOf(AS_SITTER)],
    ]);
  });

  test("an existing role's name ticks that one and stores no role", async () => {
    const device = await open(INTERPRETER);
    await name(" interpreter ");
    await shows([AS_INTERPRETER, [], true]);
    await focusedOn(BOX(AS_INTERPRETER));
    await name(roles.driver.toUpperCase());
    await shows(["driver", [], true], [AS_INTERPRETER, [], true]);
    // An event's With is its Going.
    await name(roles.with);
    await shows(["going", [], true], ["driver", [], true], [AS_INTERPRETER, [], true]);
    expect(await groupRoles(device)).toEqual([[INTERPRETER.id, "Interpreter"]]);
    expect((await writes(device)).map(([type]) => type)).toEqual(Array(3).fill("timeline_entry_need"));
  });

  test("a refused write shows its error, and nothing is stored", async () => {
    refuseSave = true;
    const device = await openDraft();
    await name("Night sitter");
    await expect.poll(() => PANEL()?.querySelector("[role=alert]")?.textContent).toContain(need.notSaved);
    await expect.poll(() => BOX(AS_SITTER)()).toBeNull();
    expect(ticked()).toEqual([]);
    expect(await device.queued()).toEqual([]);
  });

  test("Escape in the form closes the sheet with nothing written", async () => {
    const device = await renderWithDevice({
      element: <SheetPage />,
      role: "caretaker",
      fixtures: [ROSA, fx.member({ userId: ROSA.id }), VISIT],
    });
    await userEvent.click(await found(() => document.querySelector<HTMLElement>("[data-open]")));
    await userEvent.click(page.getByRole("tab", { name: sheet.needs.title }));
    await userEvent.click(await found(PILL));
    await userEvent.fill(await found(NAME), "Night sitter");
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => document.querySelector('[data-sheet="panel"]')).toBeNull();
    expect(await device.queued()).toEqual([]);
  });

  test("a member who can't write has no pill", async () => {
    await mount(VISIT.id, [INTERPRETER], "viewer");
    await found(() => document.querySelector("main"));
    expect(PILL()).toBeNull();
    expect(document.querySelector("[data-new-role-button]")).toBeNull();
  });
});

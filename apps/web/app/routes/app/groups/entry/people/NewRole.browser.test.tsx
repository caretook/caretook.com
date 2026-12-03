import type { EntryRole } from "@caretook/data/domain";
import type { EntryOfPeople } from "~/components/members/people/useEntryPeople";
import type { Device } from "../../../../../../test/device";
import type { Fixtures, GroupRole } from "../../../../../../test/fixtures";
import type { Someone } from "./peopleList";

import { customRole } from "@caretook/data/domain";
import { entryMembers as words } from "@caretook/data/i18n";
import { GROUP_ROLE_LIMITS, hereOnlyRoleId } from "@caretook/data/schema";
import { useState } from "react";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { useEntryPeople } from "~/components/members/people/useEntryPeople";
import { renderWithDevice } from "../../../../../../test/device";
import { entryMember, fx, groupRole, TEST_GROUP, TEST_USER } from "../../../../../../test/fixtures";
import { found } from "../../../../../../test/found";
import { PeopleSheet } from "./PeopleSheet";
import { RolesNeeded } from "./RolesNeeded";
import { RoleStep } from "./RoleStep";

// A group's own roles in someone's step: offered, held, and named there with
// New role, kept in the group's common roles or for the entry alone (in Roles
// needed too). Every name is made up.

const ROSA = fx.user({ id: "3b8d2f61-7c4a-4e9b-9d0e-5a6c1f2b8e47", name: "Rosa Delgado" });
const ROSA_MEMBER = fx.member({ userId: ROSA.id });
const VISIT = fx.event({ title: "Hearing check" });
const EVENT: EntryOfPeople = { id: VISIT.id, kind: "event", createdBy: TEST_USER.id };
const INTERPRETER = groupRole("Interpreter");
const SITTER = groupRole("Night sitter");
const AS_INTERPRETER = customRole(INTERPRETER.id);
const AS_SITTER = customRole(SITTER.id);
const rosa = (role: EntryRole) => entryMember(VISIT.id, role, { userId: ROSA.id });

const { roles, sheet } = words.text;
const fill = (text: string, values: Record<string, string>) =>
  Object.entries(values).reduce((s, [key, value]) => s.replaceAll(`{{${key}}}`, value), text);
const stored = () => Promise.resolve(true);
const NO_PENDING = { ids: [], onDrop: () => {}, onRestore: () => Promise.resolve({ ok: true } as const) };

/** The sheet and what opens it. */
function SheetPage() {
  const [isOpen, setOpen] = useState(false);
  const [onClose] = useState(() => () => setOpen(false));
  return (
    <main>
      <button type="button" data-open="" onClick={() => setOpen(true)}>
        {sheet.list.title}
      </button>
      <PeopleSheet
        isOpen={isOpen}
        onClose={onClose}
        entry={EVENT}
        ensureStored={stored}
        pending={NO_PENDING}
      />
    </main>
  );
}

/** The step alone, for someone new. */
function NewPage({ entry = EVENT }: { entry?: EntryOfPeople }) {
  const people = useEntryPeople(entry, true);
  const [done, setDone] = useState(false);
  if (done) return <p data-done="" />;
  return (
    <RoleStep
      entry={entry}
      who={IVO}
      name="Ivo Marsh"
      people={people}
      ensureStored={stored}
      onDone={() => setDone(true)}
    />
  );
}
const IVO: Someone = { name: "Ivo Marsh" };

const OPEN = () => document.querySelector<HTMLElement>("[data-open]");
const SHEET = () => document.querySelector<HTMLElement>('[data-sheet="panel"]');
const STEP = () => document.querySelector<HTMLElement>("[data-role-step]");
const FORM = () => document.querySelector<HTMLFormElement>("[data-new-role]");
const PILL = () => STEP()?.querySelector<HTMLElement>("[data-new-role-button]") ?? null;
const NAME = () => FORM()?.querySelector<HTMLInputElement>("input") ?? null;
const ADD_ROLE = () => FORM()?.querySelector<HTMLButtonElement>('button[type="submit"]') ?? null;
const SUBMIT = () => STEP()?.querySelector<HTMLButtonElement>('button[type="submit"]') ?? null;
const DONE = () => document.querySelector("[data-done]");
const ERROR = () => STEP()?.querySelector('[role="alert"]:not(:empty)') ?? null;
const ROLE = (name: string) => () =>
  SHEET()?.querySelector<HTMLElement>(`button[aria-label="${fill(sheet.roles.buttonLabel, { name })}"]`) ??
  null;
const CHIP = (role: EntryRole) => () =>
  STEP()?.querySelector<HTMLElement>(`button[data-role="${role}"]`) ?? null;

const chips = () =>
  [...(STEP()?.querySelectorAll<HTMLElement>("[data-role]") ?? [])].map((chip) => [
    chip.dataset.role,
    chip.textContent,
  ]);
const pressed = () =>
  [...(STEP()?.querySelectorAll<HTMLElement>('[data-role][aria-pressed="true"]') ?? [])].map(
    (chip) => chip.dataset.role,
  );
const focusedOn = (el: () => Element | null) =>
  expect.poll(() => !!el() && document.activeElement === el()).toBe(true);
const press = async (role: EntryRole) => userEvent.click(await found(CHIP(role)));
const save = async () => userEvent.click(await found(SUBMIT));

/** Opens New role, types a name and presses Add role. */
const name = async (typed: string) => {
  await userEvent.click(await found(PILL));
  await userEvent.fill(await found(NAME), typed);
  await userEvent.click(await found(ADD_ROLE));
};

const FAMILY = [ROSA, ROSA_MEMBER, VISIT];
const openRoles = async (fixtures: Fixtures) => {
  const device = await renderWithDevice({
    element: <SheetPage />,
    role: "caretaker",
    fixtures: [FAMILY, fixtures],
  });
  await userEvent.click(await found(OPEN));
  await userEvent.click(await found(ROLE("Rosa Delgado")));
  await found(STEP);
  return device;
};
const openNew = (fixtures: Fixtures = [], role: GroupRole = "caretaker", entry?: EntryOfPeople) =>
  renderWithDevice({ element: <NewPage entry={entry} />, role, fixtures: [FAMILY, fixtures] });

/** Each row on the entry, as its role and who. */
const people = async (device: Device) =>
  (
    await device.query<{ role: string; user_id: string | null; name: string | null }>(
      "SELECT role, user_id, name FROM timeline_entry_member ORDER BY role",
    )
  ).map(({ role, user_id, name }) => [role, user_id ?? name]);
const groupRoles = async (device: Device) =>
  (await device.query<{ id: string; name: string }>("SELECT id, name FROM group_role ORDER BY name")).map(
    ({ id, name }) => [id, name],
  );
const writes = async (device: Device) => (await device.queued()).map(({ op, id }) => [op, id]);

describe("the group's own roles in the step", () => {
  test("one is offered after the built-ins, pressed and saved, and taken away", async () => {
    const device = await openRoles([INTERPRETER, rosa("going")]);
    expect(chips()).toEqual([
      ["going", roles.going],
      ["driver", roles.driver],
      ["phoneSupport", roles.phoneSupport],
      [AS_INTERPRETER, "Interpreter"],
    ]);
    await press(AS_INTERPRETER);
    await save();
    await focusedOn(ROLE("Rosa Delgado"));
    expect(await writes(device)).toEqual([["PUT", rosa(AS_INTERPRETER).id]]);

    await userEvent.click(await found(ROLE("Rosa Delgado")));
    await expect.poll(pressed).toEqual(["going", AS_INTERPRETER]);
    await press(AS_INTERPRETER);
    await save();
    await focusedOn(ROLE("Rosa Delgado"));
    expect(await people(device)).toEqual([["going", ROSA.id]]);
  });

  test("one held with no row on the device is offered as Role, pressed, and Save leaves it", async () => {
    const device = await openRoles([rosa("going"), rosa(AS_SITTER)]);
    expect(chips()).toContainEqual([AS_SITTER, roles.unknown]);
    expect(pressed()).toEqual(["going", AS_SITTER]);
    await press("driver");
    await save();
    await focusedOn(ROLE("Rosa Delgado"));
    expect(await writes(device)).toEqual([["PUT", rosa("driver").id]]);
  });
});

describe("New role", () => {
  test("opens the form with focus in the name; Back changes nothing; Add role presses the new chip", async () => {
    const device = await openRoles([rosa("going")]);
    await userEvent.click(await found(PILL));
    await focusedOn(NAME);
    expect(STEP()?.hidden).toBe(true);
    await userEvent.fill(await found(NAME), "Night sitter");
    await userEvent.click(page.getByRole("button", { name: sheet.roles.back, exact: true }));
    await focusedOn(PILL);
    expect(FORM()).toBeNull();
    expect(pressed()).toEqual(["going"]);
    expect(CHIP(AS_SITTER)()).toBeNull();
    expect(await device.queued()).toEqual([]);

    await name("  night   Sitter ");
    await focusedOn(CHIP(AS_SITTER));
    expect(FORM()).toBeNull();
    expect(chips()).toContainEqual([AS_SITTER, "night Sitter"]);
    expect(pressed()).toEqual(["going", AS_SITTER]);
    expect(await device.queued()).toEqual([]);
  });

  test("Add writes the role to the group, then the person in it", async () => {
    const device = await openNew();
    await name("Night sitter");
    await focusedOn(CHIP(AS_SITTER));
    await save();
    await found(DONE);
    expect(await groupRoles(device)).toEqual([[SITTER.id, "Night sitter"]]);
    expect(await people(device)).toEqual([
      [AS_SITTER, "Ivo Marsh"],
      ["going", "Ivo Marsh"],
    ]);
  });

  test("unpressed before Save, a new role isn't written", async () => {
    const device = await openNew();
    await name("Night sitter");
    await press(AS_SITTER);
    await save();
    await found(DONE);
    expect(await groupRoles(device)).toEqual([]);
    expect(await people(device)).toEqual([["going", "Ivo Marsh"]]);
  });

  test("a built-in's name or a role of the group presses that one, one that doesn't fit says so, and none is added", async () => {
    const device = await openNew([INTERPRETER]);
    await expect.poll(pressed).toEqual(["going"]);
    await name(roles.driver.toUpperCase());
    await expect.poll(pressed).toEqual(["going", "driver"]);
    await name(` ${"interpreter"} `);
    await expect.poll(pressed).toEqual(["going", "driver", AS_INTERPRETER]);
    await press("going");
    // An event's With is its Going.
    await name(roles.with);
    await expect.poll(pressed).toEqual(["going", "driver", AS_INTERPRETER]);
    expect(chips()).toHaveLength(4);
    expect(await device.queued()).toEqual([]);

    // A built-in that doesn't fit the entry says so and adds nothing.
    await name(roles.gave);
    const error = await found(() => FORM()?.querySelector('[id$="-error"]') ?? null);
    expect(error.textContent).toBe(fill(sheet.newRole.unfitting, { name: roles.gave }));
    expect(STEP()?.hidden).toBe(true);
    await userEvent.click(page.getByRole("button", { name: sheet.roles.back, exact: true }));
    await expect.poll(pressed).toEqual(["going", "driver", AS_INTERPRETER]);
    expect(chips()).toHaveLength(4);
    expect(await device.queued()).toEqual([]);
  });

  test("a blank name can't be added, nor one over the limit", async () => {
    await openNew();
    await userEvent.click(await found(PILL));
    await userEvent.fill(await found(NAME), "   ");
    expect(ADD_ROLE()?.disabled).toBe(true);
    await userEvent.fill(await found(NAME), "x".repeat(GROUP_ROLE_LIMITS.name + 1));
    await userEvent.click(await found(ADD_ROLE));
    const error = await found(() => FORM()?.querySelector('[id$="-error"]') ?? null);
    expect(error.textContent).toBe(fill(sheet.newRole.tooLong, { max: String(GROUP_ROLE_LIMITS.name) }));
    expect(FORM()).not.toBeNull();
    await userEvent.fill(await found(NAME), "x".repeat(GROUP_ROLE_LIMITS.name));
    await userEvent.click(await found(ADD_ROLE));
    await expect.poll(() => chips().length).toBe(4);
  });

  test("a refused write stays on the step with its error", async () => {
    // The entry's kind changed under it: a symptom takes none of the group's own roles.
    const symptom = { ...VISIT, row: { ...VISIT.row, kind: "symptom" } };
    const device = await renderWithDevice({
      element: <NewPage entry={{ ...EVENT, kind: "note" }} />,
      role: "caretaker",
      fixtures: [ROSA, ROSA_MEMBER, symptom],
    });
    await name("Night sitter");
    await press("with");
    await save();
    await found(ERROR);
    expect(DONE()).toBeNull();
    expect(pressed()).toEqual([AS_SITTER]);
    expect(await groupRoles(device)).toEqual([[SITTER.id, "Night sitter"]]);
    expect(await people(device)).toEqual([]);
  });

  test("Escape closes the sheet with nothing written", async () => {
    const device = await openRoles([rosa("going")]);
    await name("Night sitter");
    await userEvent.click(await found(PILL));
    await found(NAME);
    await userEvent.keyboard("{Escape}");
    await expect.poll(SHEET).toBeNull();
    expect(await device.queued()).toEqual([]);
  });

  test("a member who can't write has no pill", async () => {
    await openNew([], "viewer");
    await found(STEP);
    expect(CHIP("going")()).not.toBeNull();
    expect(PILL()).toBeNull();
  });
});

const KEEP = () => FORM()?.querySelector<HTMLInputElement>("[data-keep-role]") ?? null;
const NEEDS = () => document.querySelector<HTMLElement>("[data-roles-needed]");
const NEEDS_PILL = () => NEEDS()?.querySelector<HTMLElement>("[data-new-role-button]") ?? null;
const NEED_BOX = (role: EntryRole) => () =>
  NEEDS()?.querySelector<HTMLInputElement>(`[data-need-role="${role}"] input[type=checkbox]`) ?? null;
const CAKE = "Brings the cake";
const HERE_ONLY = hereOnlyRoleId(TEST_GROUP.id, VISIT.id, CAKE);
const AS_CAKE = customRole(HERE_ONLY);

/** Opens New role from `pill`, types a name, sets the box and presses Add role. */
const nameKept = async (pill: () => HTMLElement | null, typed: string, keep: boolean) => {
  await userEvent.click(await found(pill));
  await userEvent.fill(await found(NAME), typed);
  const box = await found(KEEP);
  expect(box.checked).toBe(true);
  if (!keep) await userEvent.click(box);
  await userEvent.click(await found(ADD_ROLE));
};
const openNeeds = (fixtures: Fixtures = [], role: GroupRole = "caretaker") =>
  renderWithDevice({
    element: <RolesNeeded entry={EVENT} ensureStored={stored} />,
    role,
    fixtures: [FAMILY, fixtures],
  });
/** Each group role row, with its entry (null: the group's common roles). */
const roleRows = async (device: Device) =>
  (
    await device.query<{ id: string; name: string; entry_id: string | null }>(
      "SELECT id, name, entry_id FROM group_role ORDER BY name",
    )
  ).map(({ id, name, entry_id }) => [id, name, entry_id]);
const needs = async (device: Device) =>
  (await device.query<{ role: string }>("SELECT role FROM timeline_entry_need ORDER BY role")).map(
    ({ role }) => role,
  );

describe("Keep in our common roles", () => {
  test("in the step, unchecked, saving writes a role for the entry alone and the person holds it", async () => {
    const device = await openNew();
    await nameKept(PILL, CAKE, false);
    await focusedOn(CHIP(AS_CAKE));
    expect(chips()).toContainEqual([AS_CAKE, CAKE]);
    await save();
    await found(DONE);
    expect(await roleRows(device)).toEqual([[HERE_ONLY, CAKE, VISIT.id]]);
    expect(await people(device)).toEqual([
      [AS_CAKE, "Ivo Marsh"],
      ["going", "Ivo Marsh"],
    ]);
  });

  test("in the step, checked, saving writes one of the group's common roles", async () => {
    const device = await openNew();
    await nameKept(PILL, "Night sitter", true);
    await focusedOn(CHIP(AS_SITTER));
    await save();
    await found(DONE);
    expect(await roleRows(device)).toEqual([[SITTER.id, "Night sitter", null]]);
    expect(await people(device)).toContainEqual([AS_SITTER, "Ivo Marsh"]);
  });

  test("a common role's name picks it with the box off, and no role is written", async () => {
    const device = await openNew([INTERPRETER]);
    await nameKept(PILL, "interpreter", false);
    await expect.poll(pressed).toEqual(["going", AS_INTERPRETER]);
    await save();
    await found(DONE);
    expect(await roleRows(device)).toEqual([[INTERPRETER.id, "Interpreter", null]]);
    expect(await people(device)).toContainEqual([AS_INTERPRETER, "Ivo Marsh"]);
  });

  test("in Roles needed, unchecked, a role for the event alone is stored and needed; checked, a common one", async () => {
    const device = await openNeeds();
    await nameKept(NEEDS_PILL, CAKE, false);
    await expect.poll(() => NEED_BOX(AS_CAKE)()?.checked).toBe(true);
    await nameKept(NEEDS_PILL, "Night sitter", true);
    await expect.poll(() => NEED_BOX(AS_SITTER)()?.checked).toBe(true);
    expect(await roleRows(device)).toEqual([
      [HERE_ONLY, CAKE, VISIT.id],
      [SITTER.id, "Night sitter", null],
    ]);
    expect(await needs(device)).toEqual([AS_CAKE, AS_SITTER].sort());
  });

  test("in Roles needed, a common role's name with the box off ticks that one", async () => {
    const device = await openNeeds([INTERPRETER]);
    await nameKept(NEEDS_PILL, "Interpreter", false);
    await expect.poll(() => NEED_BOX(AS_INTERPRETER)()?.checked).toBe(true);
    expect(await roleRows(device)).toEqual([[INTERPRETER.id, "Interpreter", null]]);
  });
});

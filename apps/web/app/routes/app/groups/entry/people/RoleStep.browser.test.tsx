import type { EntryRole } from "@caretook/data/domain";
import type { EntryMemberRole } from "@caretook/data/schema";
import type { EntryOfPeople } from "~/components/members/people/useEntryPeople";
import type { Device } from "../../../../../../test/device";
import type { Fixtures } from "../../../../../../test/fixtures";
import type { Someone } from "./peopleList";

import { customRole } from "@caretook/data/domain";
import { entryMembers as words } from "@caretook/data/i18n";
import { useState } from "react";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { useEntryPeople } from "~/components/members/people/useEntryPeople";
import { linkMember } from "~/lib/timeline/entryMembers.sync";
import { renderWithDevice } from "../../../../../../test/device";
import {
  at,
  entryMember,
  entryNeed,
  fx,
  groupRole,
  newId,
  series,
  TEST_USER,
} from "../../../../../../test/fixtures";
import { found } from "../../../../../../test/found";
import { PeopleSheet } from "./PeopleSheet";
import { RoleStep } from "./RoleStep";

// What one person does on an entry: the step the People sheet opens from a
// row's Role, and the step alone for someone new. Every name is made up.

const ROSA = fx.user({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a61", name: "Rosa Delgado" });
const ROSA_MEMBER = fx.member({ userId: ROSA.id });
const VISIT = fx.event({ title: "Heart check" });
const EVENT: EntryOfPeople = { id: VISIT.id, kind: "event", createdBy: TEST_USER.id };
const rosa = (role: EntryMemberRole) => entryMember(VISIT.id, role, { userId: ROSA.id });
const may = (role: EntryMemberRole) => entryMember(VISIT.id, role, { name: "Aunt May" });

const { roles, person, add, sheet } = words.text;
const fill = (text: string, values: Record<string, string>) =>
  Object.entries(values).reduce((s, [key, value]) => s.replaceAll(`{{${key}}}`, value), text);

type Saving = { ensureStored?: () => Promise<boolean> };
const stored = () => Promise.resolve(true);

/** The sheet and what opens it. */
function SheetPage({
  entry,
  needs,
  ensureStored = stored,
}: Saving & { entry: EntryOfPeople; needs: boolean }) {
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
        entry={entry}
        needs={needs}
        ensureStored={ensureStored}
      />
    </main>
  );
}

/** The step alone, for someone new. */
function NewPage({ entry, who, name, ensureStored = stored }: Saving & NewProps) {
  const people = useEntryPeople(entry, true);
  const [done, setDone] = useState(false);
  if (done) return <p data-done="">{name}</p>;
  return (
    <RoleStep
      entry={entry}
      who={who}
      name={name}
      people={people}
      ensureStored={ensureStored}
      onDone={() => setDone(true)}
    />
  );
}
type NewProps = { entry: EntryOfPeople; who: Someone; name: string };
const IVO = { who: { name: "Ivo Marsh" }, name: "Ivo Marsh" };

const OPEN = () => document.querySelector<HTMLElement>("[data-open]");
const SHEET = () => document.querySelector<HTMLElement>('[data-sheet="panel"]');
const STEP = () => document.querySelector<HTMLElement>("[data-role-step]");
const SUBMIT = () => STEP()?.querySelector<HTMLButtonElement>('button[type="submit"]') ?? null;
const DONE = () => document.querySelector("[data-done]");
const ERROR = () => STEP()?.querySelector('[role="alert"]:not(:empty)') ?? null;
const ROLE = (name: string) => () =>
  SHEET()?.querySelector<HTMLElement>(`button[aria-label="${fill(sheet.roles.buttonLabel, { name })}"]`) ??
  null;
const CHIP = (role: EntryRole) => () =>
  STEP()?.querySelector<HTMLElement>(`button[data-role="${role}"]`) ?? null;
const press = async (...pick: EntryRole[]) => {
  for (const role of pick) await userEvent.click(await found(CHIP(role)));
};
const save = async () => userEvent.click(await found(SUBMIT));
const back = async () => {
  await found(STEP);
  await userEvent.click(page.getByRole("button", { name: sheet.roles.back, exact: true }));
};
const pressed = () =>
  [...(STEP()?.querySelectorAll<HTMLElement>('[data-role][aria-pressed="true"]') ?? [])].map(
    (chip) => chip.dataset.role,
  );
const fills = () =>
  [...(STEP()?.querySelectorAll("[data-role-fills]:not(:empty)") ?? [])].map((line) => line.textContent);
const titled = (title: string, name: string) =>
  expect.poll(() => page.getByRole("dialog", { name: fill(title, { name }) }).query()).not.toBeNull();
const focusedOn = (el: () => Element | null) =>
  expect.poll(() => !!el() && document.activeElement === el()).toBe(true);

const FAMILY = [ROSA, ROSA_MEMBER, VISIT];
const openSheet = async (
  fixtures: Fixtures,
  { entry = EVENT, needs = false, ensureStored }: Saving & { entry?: EntryOfPeople; needs?: boolean } = {},
) => {
  const device = await renderWithDevice({
    element: <SheetPage entry={entry} needs={needs} ensureStored={ensureStored} />,
    role: "caretaker",
    fixtures: [FAMILY, fixtures],
  });
  await userEvent.click(await found(OPEN));
  await found(SHEET);
  return device;
};
const openRoles = async (name: string, ...rest: Parameters<typeof openSheet>) => {
  const device = await openSheet(...rest);
  await userEvent.click(await found(ROLE(name)));
  await found(STEP);
  return device;
};
const openNew = (props: NewProps & Saving, fixtures: Fixtures = []) =>
  renderWithDevice({ element: <NewPage {...props} />, role: "caretaker", fixtures: [FAMILY, fixtures] });

/** Each row on the entry, as its role and who. */
const people = async (device: Device) =>
  (
    await device.query<{ role: string; user_id: string | null; name: string | null }>(
      "SELECT role, user_id, name FROM timeline_entry_member ORDER BY role",
    )
  ).map(({ role, user_id, name }) => [role, user_id ?? name]);
/** The writes queued: put or deleted, and which row. */
const writes = async (device: Device) => (await device.queued()).map(({ op, id }) => [op, id]);

describe("the step for someone already on it", () => {
  test("opens with their roles pressed, saves exactly the difference, and refuses none", async () => {
    const [going, phone] = [rosa("going"), rosa("phoneSupport")];
    const device = await openRoles("Rosa Delgado", [going, phone, may("driver"), may("going")]);
    expect(pressed()).toEqual(["going", "phoneSupport"]);
    await titled(sheet.roles.title, "Rosa Delgado");
    await focusedOn(STEP);
    expect(SUBMIT()?.textContent).toBe(sheet.roles.save);
    expect(CHIP("with")()).toBeNull();
    expect(await device.queued()).toEqual([]);

    await press("going", "phoneSupport");
    await expect.poll(() => SUBMIT()?.disabled).toBe(true);
    await press("going", "phoneSupport");
    await expect.poll(() => SUBMIT()?.disabled).toBe(false);

    await press("driver", "phoneSupport");
    expect(await device.queued()).toEqual([]);
    await save();
    await focusedOn(ROLE("Rosa Delgado"));
    expect(STEP()).toBeNull();
    expect(await writes(device)).toEqual([
      ["PUT", rosa("driver").id],
      ["DELETE", phone.id],
    ]);
    await expect.poll(() => SHEET()?.textContent).toContain([roles.going, roles.driver].join(" · "));
  });

  test("and for a typed name, every row of it", async () => {
    const other = entryMember(VISIT.id, "going", { name: "aunt may" }, { createdAt: at() });
    const driving = may("driver");
    const device = await openRoles("Aunt May", [may("going"), other, driving, rosa("going")]);
    expect(pressed()).toEqual(["going", "driver"]);
    await press("going", "phoneSupport");
    await save();
    await focusedOn(ROLE("Aunt May"));
    expect(await people(device)).toEqual([
      ["driver", "Aunt May"],
      ["going", ROSA.id],
      ["phoneSupport", "Aunt May"],
    ]);
    expect((await writes(device)).map(([op]) => op)).toEqual(["PUT", "DELETE", "DELETE"]);
  });

  test("a role given elsewhere meanwhile shows, and the save leaves it", async () => {
    const device = await openRoles("Rosa Delgado", [rosa("going")]);
    await press("phoneSupport");
    await device.sync(rosa("driver"));
    await expect.poll(pressed).toEqual(["going", "driver", "phoneSupport"]);
    await save();
    await focusedOn(ROLE("Rosa Delgado"));
    expect(await writes(device)).toEqual([["PUT", rosa("phoneSupport").id]]);
  });

  test("unticking Going on an event takes their With row too", async () => {
    const device = await openRoles("Rosa Delgado", [rosa("going"), rosa("with"), rosa("driver")]);
    await press("going");
    await save();
    await focusedOn(ROLE("Rosa Delgado"));
    expect(await people(device)).toEqual([["driver", ROSA.id]]);
  });

  test("Back changes nothing and the step starts over; Escape closes the sheet, focus on its opener", async () => {
    const device = await openRoles("Rosa Delgado", [may("driver"), rosa("going")]);
    await press("phoneSupport");
    await back();
    await focusedOn(ROLE("Rosa Delgado"));
    expect(STEP()).toBeNull();
    await titled(sheet.list.title, "");
    expect(await device.queued()).toEqual([]);
    await userEvent.keyboard("{Enter}");
    await found(STEP);
    expect(pressed()).toEqual(["going"]);

    await press("driver");
    await userEvent.keyboard("{Escape}");
    await expect.poll(SHEET).toBeNull();
    await focusedOn(OPEN);
    expect(await device.queued()).toEqual([]);
    await userEvent.click(await found(OPEN));
    await found(ROLE("Rosa Delgado"));
    expect(STEP()).toBeNull();
  });

  test("a former member has no Role", async () => {
    await openSheet([may("driver"), entryMember(VISIT.id, "going", { userId: newId() })]);
    await found(ROLE("Aunt May"));
    expect(ROLE(person.former)()).toBeNull();
    expect(document.querySelectorAll("[data-person-role]")).toHaveLength(1);
    expect(document.querySelectorAll("[data-sheet-remove]")).toHaveLength(2);
  });

  test("a member who leaves the group meanwhile: back to the list, on their ×", async () => {
    const device = await openRoles("Rosa Delgado", [may("driver"), rosa("going")]);
    await device.unsync([ROSA_MEMBER]);
    await expect.poll(STEP).toBeNull();
    await focusedOn(
      () =>
        SHEET()?.querySelector(`[aria-label="${fill(sheet.list.remove, { name: person.former })}"]`) ?? null,
    );
    expect(await device.queued()).toEqual([]);
  });

  test("a refused write shows on the step, and what was written before it stays", async () => {
    const cook = groupRole("Cook");
    const asCook = customRole(cook.id) as EntryMemberRole;
    const device = await openRoles("Aunt May", [cook, may("phoneSupport")]);
    await device.unsync(
      await device.query("SELECT 'timeline_entry_member' AS \"table\", id FROM timeline_entry_member"),
    );
    await expect.poll(pressed).toEqual([]);
    await press("going", asCook);
    // The role leaves this device before the save: Going is written, the role refused.
    await device.unsync([cook]);
    await save();
    await found(ERROR);
    expect(await people(device)).toEqual([["going", "Aunt May"]]);
    expect(pressed()).toEqual(["going", asCook]);
    expect(SHEET()?.contains(STEP())).toBe(true);
  });

  test("a save that can't store the entry says so and writes nothing", async () => {
    const ensureStored = () => Promise.resolve(false);
    const device = await openRoles("Rosa Delgado", [rosa("going")], { ensureStored });
    await press("driver");
    await save();
    expect((await found(ERROR)).textContent).toBe(add.notSaved);
    expect(await device.queued()).toEqual([]);
  });
});

describe("a needed role", () => {
  const line = (role: EntryMemberRole, name: string) => fill(sheet.roles.fills, { role: roles[role], name });

  test("the line says who would fill a role nobody holds, and none for one someone holds", async () => {
    await openRoles(
      "Rosa Delgado",
      [rosa("going"), may("driver"), entryNeed(VISIT.id, "driver"), entryNeed(VISIT.id, "phoneSupport")],
      { needs: true },
    );
    expect(fills()).toEqual([]);
    await press("driver");
    await expect.poll(pressed).toContain("driver");
    expect(fills()).toEqual([]);
    await press("phoneSupport");
    await expect.poll(fills).toEqual([line("phoneSupport", "Rosa Delgado")]);
    await press("phoneSupport");
    await expect.poll(fills).toEqual([]);
  });

  test("where needs don't show (a past event): no line", async () => {
    await openRoles("Rosa Delgado", [rosa("going"), entryNeed(VISIT.id, "driver")]);
    await press("driver");
    await expect.poll(pressed).toContain("driver");
    expect(fills()).toEqual([]);
  });

  test("a need for With on an event reads as Going", async () => {
    await openNew({ entry: EVENT, ...IVO }, entryNeed(VISIT.id, "with"));
    await expect.poll(fills).toEqual([line("going", "Ivo Marsh")]);
  });
});

describe("the step for someone new", () => {
  test("has the first role pressed, and Add links every pressed one", async () => {
    const device = await openNew({ entry: EVENT, ...IVO });
    await expect.poll(pressed).toEqual(["going"]);
    expect(SUBMIT()?.textContent).toBe(sheet.roles.add);
    await press("driver");
    expect(await device.queued()).toEqual([]);
    await save();
    await found(DONE);
    expect(await people(device)).toEqual([
      ["driver", "Ivo Marsh"],
      ["going", "Ivo Marsh"],
    ]);
  });

  test("on a note With is the one role, and there's no new role to name", async () => {
    const note = fx.note({ text: "Slept well" });
    const cook = groupRole("Cook");
    await openNew({ entry: { id: note.id, kind: "note", createdBy: TEST_USER.id }, ...IVO }, [note, cook]);
    await expect.poll(pressed).toEqual(["with"]);
    const chips = [...(STEP()?.querySelectorAll<HTMLElement>("[data-role]") ?? [])];
    expect(chips.map((chip) => chip.dataset.role)).toEqual(["with"]);
    expect(STEP()?.querySelector("[data-new-role-button]")).toBeNull();
  });

  test("a draft is saved first, only on Add", async () => {
    const draft = fx.event({ title: "Eye check" });
    const test: { device?: Device; saves: number } = { saves: 0 };
    const ensureStored = async () => {
      test.saves++;
      await test.device?.sync(draft);
      return true;
    };
    const device = await openNew({
      entry: { ...EVENT, id: draft.id, createdBy: null },
      ...IVO,
      ensureStored,
    });
    test.device = device;
    await press("driver");
    expect(test.saves).toBe(0);
    await save();
    await found(DONE);
    expect(test.saves).toBe(1);
    expect(await people(device)).toEqual([
      ["driver", "Ivo Marsh"],
      ["going", "Ivo Marsh"],
    ]);
  });

  test("a step tried again after a refusal writes what is left", async () => {
    const tries = { count: 0 };
    const ensureStored = () => Promise.resolve(tries.count++ > 0);
    const device = await openNew({ entry: EVENT, ...IVO, ensureStored });
    await save();
    await found(ERROR);
    // Put on it by another device meanwhile.
    expect((await linkMember(device.db, VISIT.id, "going", IVO.who)).ok).toBe(true);
    // The submit turns from Add to Save once that shows; a press on its way meanwhile would look for "Add".
    await expect.poll(() => SUBMIT()?.textContent).toBe(sheet.roles.save);
    await press("driver");
    await save();
    await found(DONE);
    expect(await people(device)).toEqual([
      ["driver", "Ivo Marsh"],
      ["going", "Ivo Marsh"],
    ]);
  });

  test("on a visit of a repeating event: one question for every built-in role pressed, a group's own for this visit", async () => {
    const weekly = series({ title: "Heart check" });
    const visit = { ...VISIT, row: { ...VISIT.row, series_id: weekly.id, series_day: "2026-11-20" } };
    const interpreter = groupRole("Interpreter");
    const own = customRole(interpreter.id);
    const entry = { ...EVENT, seriesId: weekly.id };
    const device = await openNew({ entry, who: { userId: ROSA.id }, name: "Rosa Delgado" }, [
      weekly,
      visit,
      interpreter,
    ]);
    await press("driver", own);
    await save();
    await found(() => document.querySelector("dialog[open][data-need-scope=fill]"));
    expect(await people(device)).toEqual([]);
    await userEvent.click(page.getByRole("button", { name: words.text.need.scope.every, exact: true }));
    await found(DONE);
    expect((await people(device)).sort()).toEqual(
      [
        ["driver", ROSA.id],
        ["going", ROSA.id],
        [own, ROSA.id],
      ].sort(),
    );
    const standing = await device.query<{ role: string }>(
      "SELECT role FROM appointment_series_role WHERE user_id = ? ORDER BY role",
      [ROSA.id],
    );
    expect(standing.map(({ role }) => role)).toEqual(["driver", "going"]);
  });
});

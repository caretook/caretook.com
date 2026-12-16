import type { EntryMemberRole } from "@caretook/data/schema";
import type { EntryOfPeople } from "~/components/members/people/useEntryPeople";
import type { Device } from "../../../../../../test/device";
import type { Fixtures } from "../../../../../../test/fixtures";

import { customRole } from "@caretook/data/domain";
import { entryMembers as words } from "@caretook/data/i18n";
import { ENTRY_MEMBER_LIMITS } from "@caretook/data/schema";
import { useState } from "react";
import { describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../../test/device";
import { entryMember, fx, groupRole, TEST_USER } from "../../../../../../test/fixtures";
import { found } from "../../../../../../test/found";
import { secondGroup } from "../../providers/providerWorld";
import { PeopleSheet } from "./PeopleSheet";

// The Manage caretakers sheet's search: what it lists for what's typed, and
// what each pick does. Every name is made up.

const JUDY = fx.user({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a71", name: "Judy Lark" });
const OSEI = fx.provider({ name: "Dr. Judy Osei" });
const VISIT = fx.event({ title: "Heart check" });
const EVENT: EntryOfPeople = { id: VISIT.id, kind: "event", createdBy: TEST_USER.id };
const judy = (role: EntryMemberRole) => entryMember(VISIT.id, role, { userId: JUDY.id });
const may = (role: EntryMemberRole) => entryMember(VISIT.id, role, { name: "Aunt May" });

const { roles, add, sheet } = words.text;
const { search } = sheet;
const named = (text: string, name: string) => text.replaceAll("{{name}}", name);
const asPerson = (name: string) => named(add.typed, name);

const stored = () => Promise.resolve(true);

function SheetPage() {
  const [isOpen, setOpen] = useState(false);
  const [onClose] = useState(() => () => setOpen(false));
  return (
    <main>
      <button type="button" data-open="" onClick={() => setOpen(true)}>
        {sheet.list.title}
      </button>
      <PeopleSheet isOpen={isOpen} onClose={onClose} entry={EVENT} ensureStored={stored} />
    </main>
  );
}

const OPEN = () => document.querySelector<HTMLElement>("[data-open]");
const SHEET = () => document.querySelector<HTMLElement>('[data-sheet="panel"]');
const BOX = () => document.querySelector<HTMLInputElement>("[data-people-search] input");
const LIST = () => document.querySelector<HTMLElement>('[role="listbox"]');
const STEP = () => document.querySelector<HTMLElement>("[data-role-step]");
const SUBMIT = () => STEP()?.querySelector<HTMLButtonElement>('button[type="submit"]') ?? null;
const BACK = () =>
  [...(STEP()?.querySelectorAll("button") ?? [])].find((b) => b.textContent === sheet.roles.back) ?? null;
const ERROR = () => SHEET()?.querySelector('[role="alert"]:not(:empty)') ?? null;
const CHIP = (role: EntryMemberRole) => () =>
  STEP()?.querySelector<HTMLElement>(`button[data-role="${role}"]`) ?? null;
const ROLE = (name: string) => () =>
  SHEET()?.querySelector<HTMLElement>(
    `[data-person-role][aria-label="${named(sheet.roles.buttonLabel, name)}"]`,
  ) ?? null;
const label = (option: Element) => option.firstElementChild?.textContent ?? "";
const options = () => [...(LIST()?.querySelectorAll('[role="option"]') ?? [])].map(label);
const OPTION = (text: string) => () =>
  [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((o) => label(o) === text);
const pressed = () =>
  [...(STEP()?.querySelectorAll<HTMLElement>('[data-role][aria-pressed="true"]') ?? [])].map(
    (chip) => chip.dataset.role,
  );
const focusedOn = (el: () => Element | null) =>
  expect.poll(() => !!el() && document.activeElement === el()).toBe(true);
const type = async (text: string) => {
  await userEvent.click(await found(BOX));
  await userEvent.fill(await found(BOX), text);
};
const choose = async (text: string) => userEvent.click(await found(OPTION(text)));
const press = async (role: EntryMemberRole) => userEvent.click(await found(CHIP(role)));
const save = async () => userEvent.click(await found(SUBMIT));

const open = async (fixtures: Fixtures = []) => {
  const device = await renderWithDevice({
    element: <SheetPage />,
    role: "caretaker",
    fixtures: [JUDY, fx.member({ userId: JUDY.id }), OSEI, VISIT, fixtures],
  });
  await userEvent.click(await found(OPEN));
  await found(BOX);
  return device;
};

const people = async (device: Device) =>
  (
    await device.query<{ role: string; user_id: string | null; name: string | null }>(
      "SELECT role, user_id, name FROM timeline_entry_member ORDER BY role, user_id, name",
    )
  ).map(({ role, user_id, name }) => [role, user_id ?? name]);

describe("what it lists", () => {
  test("members and the typed name, never a provider, the group's or another group's", async () => {
    const device = await open(secondGroup());
    await type("Judy");
    await expect.poll(options).toEqual(["Judy Lark", asPerson("Judy")]);
    await type("Dr. Grace Lindqvist");
    await expect.poll(options).toEqual([asPerson("Dr. Grace Lindqvist")]);
    // A member's full name has no typed person.
    await type("judy lark");
    await expect.poll(options).toEqual(["Judy Lark"]);
    expect(await device.queued()).toEqual([]);
  });

  test("a name over the limit has no choice", async () => {
    await open();
    const long = "a".repeat(ENTRY_MEMBER_LIMITS.name);
    await type(long);
    await expect.poll(options).toEqual([asPerson(long)]);
    await type(`${long}a`);
    // The empty list's line is its one row.
    await expect.poll(options).toEqual([search.noMatch]);
  });
});

describe("someone new", () => {
  test("a member, then a typed name, go to their roles; Add puts them on with every one pressed, focus on their Role", async () => {
    const device = await open([may("going")]);
    await type("judy");
    await choose("Judy Lark");
    await focusedOn(STEP);
    await expect.poll(LIST).toBeNull();
    expect(pressed()).toEqual(["going"]);
    await press("driver");
    expect(await device.queued()).toEqual([]);
    await save();
    await focusedOn(ROLE("Judy Lark"));
    expect(await people(device)).toEqual([
      ["driver", JUDY.id],
      ["going", "Aunt May"],
      ["going", JUDY.id],
    ]);
    expect(BOX()?.value).toBe("");
    expect(LIST()).toBeNull();

    await type("Ivo Marsh");
    await choose(asPerson("Ivo Marsh"));
    await focusedOn(STEP);
    await expect.poll(LIST).toBeNull();
    expect(pressed()).toEqual(["going"]);
    await press("driver");
    await save();
    await focusedOn(ROLE("Ivo Marsh"));
    expect((await people(device)).map((row) => row.join("|")).sort()).toEqual(
      [
        ["driver", JUDY.id],
        ["driver", "Ivo Marsh"],
        ["going", "Aunt May"],
        ["going", JUDY.id],
        ["going", "Ivo Marsh"],
      ]
        .map((row) => row.join("|"))
        .sort(),
    );
    expect(BOX()?.value).toBe("");
    expect(LIST()).toBeNull();
  });

  test("with the keyboard, Enter opens the roles and presses nothing there", async () => {
    const device = await open();
    await type("judy");
    await found(OPTION("Judy Lark"));
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await focusedOn(STEP);
    await device.settle();
    expect(await device.queued()).toEqual([]);
  });

  test("Back puts nobody on, and focus is on the search's place, its list closed", async () => {
    const device = await open();
    await type("judy");
    await choose("Judy Lark");
    await userEvent.click(await found(BACK));
    await focusedOn(() => document.querySelector("[data-people-search]"));
    expect(LIST()).toBeNull();
    expect(await device.queued()).toEqual([]);
  });

  test("a write refused midway stays on the step with the error, and what was written stays", async () => {
    const cook = groupRole("Cook");
    const asCook = customRole(cook.id) as EntryMemberRole;
    const device = await open(cook);
    await type("Ivo Marsh");
    await choose(asPerson("Ivo Marsh"));
    await press(asCook);
    // The role leaves this device before the save: Going is written, the role refused.
    await device.unsync([cook]);
    await save();
    await found(ERROR);
    expect(STEP()?.contains(ERROR())).toBe(true);
    expect(await people(device)).toEqual([["going", "Ivo Marsh"]]);
    expect(pressed()).toEqual(["going", asCook]);
  });
});

describe("someone already there", () => {
  test("a member, then their typed name in another case, open their roles, as it's written there", async () => {
    const device = await open([judy("driver"), may("driver")]);
    await type("judy");
    await choose("Judy Lark");
    await found(STEP);
    expect(pressed()).toEqual(["driver"]);
    expect(SUBMIT()?.textContent).toBe(sheet.roles.save);
    await userEvent.click(await found(BACK));
    await type("aunt may");
    await choose(asPerson("aunt may"));
    await found(STEP);
    expect(pressed()).toEqual(["driver"]);
    await press("phoneSupport");
    await save();
    await focusedOn(ROLE("Aunt May"));
    expect((await people(device)).map((row) => row.join("|")).sort()).toEqual(
      [`driver|${JUDY.id}`, "driver|Aunt May", "phoneSupport|Aunt May"].sort(),
    );
    await expect.poll(() => SHEET()?.textContent).toContain([roles.driver, roles.phoneSupport].join(" · "));
  });
});

describe("Escape in it", () => {
  test("closes its list, then the sheet, writing nothing", async () => {
    const device = await open();
    await userEvent.click(await found(BOX));
    await userEvent.fill(await found(BOX), "judy");
    await found(OPTION("Judy Lark"));
    await userEvent.keyboard("{Escape}");
    await expect.poll(LIST).toBeNull();
    await device.settle();
    expect(SHEET()).not.toBeNull();
    await focusedOn(BOX);
    await userEvent.keyboard("{Escape}");
    await expect.poll(SHEET).toBeNull();
    await focusedOn(OPEN);
    expect(await device.queued()).toEqual([]);
  });
});

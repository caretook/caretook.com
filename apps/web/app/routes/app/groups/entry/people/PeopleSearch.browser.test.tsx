import type { EntryMemberRole } from "@caretook/data/schema";
import type { EntryOfPeople } from "~/components/members/people/useEntryPeople";
import type { Device } from "../../../../../../test/device";
import type { Fixtures } from "../../../../../../test/fixtures";

import { customRole } from "@caretook/data/domain";
import { entryMembers as words } from "@caretook/data/i18n";
import { ENTRY_MEMBER_LIMITS, PROVIDER_LIMITS } from "@caretook/data/schema";
import { useState } from "react";
import { describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { fromGroupHeading } from "~/lib/providers/importWording";
import { renderWithDevice } from "../../../../../../test/device";
import { entryMember, fx, groupRole, TEST_USER } from "../../../../../../test/fixtures";
import { found } from "../../../../../../test/found";
import { LINDQVIST, secondGroup } from "../../providers/providerWorld";
import { PeopleSheet } from "./PeopleSheet";

// The People sheet's one search: what it lists for what's typed, and what each
// pick does. Every name is made up.

const JUDY = fx.user({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a71", name: "Judy Lark" });
const OSEI = fx.provider({ name: "Dr. Judy Osei" });
const VISIT = fx.event({ title: "Heart check" });
const EVENT: EntryOfPeople = { id: VISIT.id, kind: "event", createdBy: TEST_USER.id };
const judy = (role: EntryMemberRole) => entryMember(VISIT.id, role, { userId: JUDY.id });
const may = (role: EntryMemberRole) => entryMember(VISIT.id, role, { name: "Aunt May" });

const { roles, add, sheet } = words.text;
const { search } = sheet;
const named = (text: string, name: string) => text.replaceAll("{{name}}", name);
const asProvider = (name: string) => named(search.addProvider, name);
const asPerson = (name: string) => named(add.typed, name);

const stored = () => Promise.resolve(true);
const NO_PENDING = { ids: [], onDrop: () => {}, onRestore: () => Promise.resolve({ ok: true } as const) };
type Opened = { entry?: EntryOfPeople; ensureStored?: () => Promise<boolean> };

function SheetPage({ entry = EVENT, ensureStored = stored }: Opened) {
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
        ensureStored={ensureStored}
        pending={NO_PENDING}
      />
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
const sections = () =>
  [...(LIST()?.querySelectorAll('[role="group"]') ?? [])].map((group) => [
    document.getElementById(group.getAttribute("aria-labelledby") ?? "")?.textContent,
    ...[...group.querySelectorAll('[role="option"]')].map(label),
  ]);
const OPTION = (text: string) => () =>
  [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((o) => label(o) === text);
const pressed = () =>
  [...(STEP()?.querySelectorAll<HTMLElement>('[data-role][aria-pressed="true"]') ?? [])].map(
    (chip) => chip.dataset.role,
  );
const rows = () =>
  [...document.querySelectorAll("[data-sheet-row]")].map((row) => row.querySelector("p")?.textContent);
const focusedOn = (el: () => Element | null) =>
  expect.poll(() => !!el() && document.activeElement === el()).toBe(true);
const type = async (text: string) => {
  await userEvent.click(await found(BOX));
  await userEvent.fill(await found(BOX), text);
};
const choose = async (text: string) => userEvent.click(await found(OPTION(text)));
const press = async (role: EntryMemberRole) => userEvent.click(await found(CHIP(role)));
const save = async () => userEvent.click(await found(SUBMIT));
const ready = async () => {
  await focusedOn(BOX);
  await expect.poll(() => BOX()?.value).toBe("");
  await expect.poll(LIST).toBeNull();
};

const open = async (fixtures: Fixtures = [], props: Opened = {}) => {
  const device = await renderWithDevice({
    element: <SheetPage {...props} />,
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
      "SELECT role, user_id, name FROM timeline_entry_member ORDER BY role",
    )
  ).map(({ role, user_id, name }) => [role, user_id ?? name]);
const linked = async (device: Device) =>
  (
    await device.query<{ name: string }>(
      "SELECT p.name FROM timeline_entry_provider l JOIN provider p ON p.id = l.provider_id ORDER BY p.name",
    )
  ).map(({ name }) => name);

describe("what it lists", () => {
  test("members, providers, then the typed name as a provider and as a person", async () => {
    const device = await open();
    await type("Judy");
    await expect.poll(options).toEqual(["Judy Lark", "Dr. Judy Osei", asProvider("Judy"), asPerson("Judy")]);
    expect(sections()).toEqual([
      [search.providers, "Dr. Judy Osei"],
      [search.newProvider, asProvider("Judy")],
    ]);
    expect(await device.queued()).toEqual([]);
    // A member's full name has no typed person, a provider's no typed provider.
    await type("judy lark");
    await expect.poll(options).toEqual(["Judy Lark", asProvider("judy lark")]);
    await type("dr. judy osei");
    await expect.poll(options).toEqual(["Dr. Judy Osei", asPerson("dr. judy osei")]);
  });

  test("another group's matches come between the providers and the typed name", async () => {
    await open(secondGroup());
    await type("dr");
    await expect.poll(sections).toEqual([
      [search.providers, "Dr. Judy Osei"],
      [fromGroupHeading("Lou Lindqvist"), "Dr. Grace Lindqvist"],
      [search.newProvider, asProvider("dr")],
    ]);
    expect(options().at(-1)).toBe(asPerson("dr"));
  });

  test("a linked provider isn't offered, nor its name as a new one", async () => {
    await open(fx.link(VISIT.id, OSEI.id));
    await expect.poll(rows).toContain("Dr. Judy Osei");
    await type("Dr. Judy Osei");
    await expect.poll(options).toEqual([asPerson("Dr. Judy Osei")]);
  });

  test("a name over a limit has no choice of its kind", async () => {
    await open();
    const long = "a".repeat(ENTRY_MEMBER_LIMITS.name);
    await type(long);
    await expect.poll(options).toEqual([asProvider(long), asPerson(long)]);
    await type(`${long}a`);
    await expect.poll(options).toEqual([asProvider(`${long}a`)]);
    await type("a".repeat(PROVIDER_LIMITS.name + 1));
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

describe("a provider", () => {
  test("of the group's links at once, and the box is ready for the next", async () => {
    const device = await open();
    await type("osei");
    await choose("Dr. Judy Osei");
    await expect.poll(rows).toEqual(["Dr. Judy Osei"]);
    await ready();
    expect(await linked(device)).toEqual(["Dr. Judy Osei"]);
    expect(STEP()).toBeNull();
    await userEvent.keyboard("Dr. Ana Wren");
    await choose(asProvider("Dr. Ana Wren"));
    await expect.poll(() => linked(device)).toEqual(["Dr. Ana Wren", "Dr. Judy Osei"]);
    await ready();
  });

  test("another group's is copied here and linked", async () => {
    const device = await open(secondGroup());
    await type("grace");
    await choose("Dr. Grace Lindqvist");
    await expect.poll(() => linked(device)).toEqual(["Dr. Grace Lindqvist"]);
    const copies = await device.query<{ id: string }>(
      "SELECT p.id FROM provider p JOIN timeline_entry_provider l ON l.provider_id = p.id AND l.group_id = p.group_id",
    );
    expect(copies).toHaveLength(1);
    expect(copies[0]?.id).not.toBe(LINDQVIST.id);
    await ready();
  });

  test("on a draft, the pick saves it first", async () => {
    const draft = fx.event({ title: "Eye check" });
    const saving: { device?: Device; saves: number } = { saves: 0 };
    const ensureStored = async () => {
      saving.saves++;
      await saving.device?.sync(draft);
      return true;
    };
    const device = await open([], { entry: { ...EVENT, id: draft.id, createdBy: null }, ensureStored });
    saving.device = device;
    await type("osei");
    expect(saving.saves).toBe(0);
    await choose("Dr. Judy Osei");
    await expect.poll(() => linked(device)).toEqual(["Dr. Judy Osei"]);
    expect(saving.saves).toBe(1);
  });

  test("a draft's failed save links nothing and says so: one of the group's, a new one, another group's", async () => {
    const device = await open(secondGroup(), { ensureStored: () => Promise.resolve(false) });
    for (const [typed, choice] of [
      ["osei", "Dr. Judy Osei"],
      ["Dr. Ana Wren", asProvider("Dr. Ana Wren")],
      ["grace", "Dr. Grace Lindqvist"],
    ] as const) {
      await type(typed);
      await choose(choice);
      expect((await found(ERROR)).textContent).toBe(search.notSaved);
      expect(await linked(device)).toEqual([]);
      expect(await device.queued()).toEqual([]);
    }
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

import type { EntryMemberRole } from "@caretook/data/schema";
import type { EntryOfPeople } from "~/components/members/people/useEntryPeople";
import type { Device } from "../../../../../../test/device";
import type { Fixtures } from "../../../../../../test/fixtures";

import { entryMembers as words } from "@caretook/data/i18n";
import { PROVIDER_LIMITS } from "@caretook/data/schema";
import { useState } from "react";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../../test/device";
import { entryMember, fx, TEST_USER } from "../../../../../../test/fixtures";
import { found } from "../../../../../../test/found";
import { secondGroup } from "../../providers/providerWorld";
import { PeopleSheet } from "./PeopleSheet";

// The Manage caretakers sheet's search: what it lists for what's typed, and
// what each pick does. Every name is made up.

const JUDY = fx.user({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a71", name: "Judy Lark" });
const OSEI = fx.provider({ name: "Dr. Judy Osei" });
const CLINIC = fx.provider({ name: "Marsh Street Clinic", type: "practice" });
const DEE = fx.provider({ name: "Dee Marsh", type: "neighbor" });
const VISIT = fx.event({ title: "Heart check" });
const EVENT: EntryOfPeople = { id: VISIT.id, kind: "event", createdBy: TEST_USER.id };
const judy = (role: EntryMemberRole) => entryMember(VISIT.id, role, { userId: JUDY.id });
const may = (role: EntryMemberRole) => entryMember(VISIT.id, role, { name: "Aunt May" });

const { roles, assign, sections, sheet } = words.text;
const named = (text: string, name: string) => text.replaceAll("{{name}}", name);
const asPerson = (name: string) => named(assign.add, name);

const stored = () => Promise.resolve(true);

function SheetPage() {
  const [isOpen, setOpen] = useState(false);
  const [onClose] = useState(() => () => setOpen(false));
  return (
    <main>
      <button type="button" data-open="" onClick={() => setOpen(true)}>
        {sections.assigned}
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
    await device.query<{ role: string; who: string | null }>(
      `SELECT m.role, coalesce(m.user_id, m.name, 'saved ' || p.name) AS who
       FROM timeline_entry_member m LEFT JOIN provider p ON p.id = m.contact_id ORDER BY m.role, m.user_id, m.name`,
    )
  ).map(({ role, who }) => [role, who]);
const personIds = (device: Device) =>
  device.query<{ id: string }>("SELECT id FROM provider WHERE name = 'Ivo Marsh' AND deleted_at IS NULL");

describe("what it lists", () => {
  test("members, saved people and the typed name, never a place or another group's", async () => {
    const device = await open([secondGroup(), CLINIC, DEE]);
    await type("Judy");
    await expect.poll(options).toEqual(["Judy Lark", "Dr. Judy Osei", asPerson("Judy")]);
    await type("Marsh");
    await expect.poll(options).toEqual(["Dee Marsh", asPerson("Marsh")]);
    await type("Dr. Grace Lindqvist");
    await expect.poll(options).toEqual([asPerson("Dr. Grace Lindqvist")]);
    expect(await device.queued()).toEqual([]);
  });

  test("a new name typed and not picked: closing asks; a name that finds someone is a search, and doesn't", async () => {
    await open();
    await type("Judy");
    // Its list closes; the words stay.
    await userEvent.keyboard("{Escape}");
    await userEvent.click(page.getByRole("button", { name: "Close", exact: true }));
    await expect.poll(SHEET).toBeNull();
    await userEvent.click(await found(OPEN));
    await type("Ivo Marsh");
    await userEvent.keyboard("{Escape}");
    await userEvent.click(page.getByRole("button", { name: "Close", exact: true }));
    await userEvent.click(page.getByRole("button", { name: "Keep editing" }));
    await expect.poll(() => BOX()?.value).toBe("Ivo Marsh");
    // Too long to add, it is still words typed.
    await type("a".repeat(PROVIDER_LIMITS.name + 1));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(page.getByRole("button", { name: "Close", exact: true }));
    await expect.element(page.getByRole("heading", { name: "Discard changes?" })).toBeVisible();
  });

  test("someone new, chosen but in no saved role yet: closing the sheet asks", async () => {
    await open();
    await type("Ivo Marsh");
    await choose(asPerson("Ivo Marsh"));
    await found(STEP);
    await userEvent.click(page.getByRole("button", { name: "Close", exact: true }));
    await expect.element(page.getByRole("heading", { name: "Discard changes?" })).toBeVisible();
  });

  test("a name over the limit has no choice", async () => {
    await open();
    const long = "a".repeat(PROVIDER_LIMITS.name);
    await type(long);
    await expect.poll(options).toEqual([asPerson(long)]);
    await type(`${long}a`);
    // The empty list's line is its one row.
    await expect.poll(options).toEqual([assign.none]);
  });
});

describe("someone new", () => {
  test("a member, then a new person, go to their roles; Add puts them on with every one pressed, focus on their Role", async () => {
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
    ]);
    expect(BOX()?.value).toBe("");
    expect(LIST()).toBeNull();

    await type("Ivo Marsh");
    await choose(asPerson("Ivo Marsh"));
    await focusedOn(STEP);
    await expect.poll(LIST).toBeNull();
    expect(pressed()).toEqual(["going"]);
    await press("driver");
    await press("phoneSupport");
    await save();
    await focusedOn(ROLE("Ivo Marsh"));
    expect((await people(device)).map((row) => row.join("|")).sort()).toEqual(
      [
        ["driver", JUDY.id],
        ["driver", "saved Ivo Marsh"],
        ["going", "Aunt May"],
        ["phoneSupport", "saved Ivo Marsh"],
      ]
        .map((row) => row.join("|"))
        .sort(),
    );
    expect(BOX()?.value).toBe("");
    expect(LIST()).toBeNull();
    // Saved once, for both roles, and one Undo takes back all of it.
    expect(await personIds(device)).toHaveLength(1);
    const toast = page.getByRole("alertdialog", { name: named(assign.saved, "Ivo Marsh") });
    await userEvent.click(toast.getByRole("button", { name: "Undo" }));
    await expect.poll(() => personIds(device)).toEqual([]);
    expect((await people(device)).map((row) => row.join("|")).sort()).toEqual(
      [`driver|${JUDY.id}`, "going|Aunt May"].sort(),
    );
  });

  test("a saved person goes to their roles, and is on it as themselves", async () => {
    const device = await open([DEE]);
    await type("dee");
    await choose("Dee Marsh");
    await focusedOn(STEP);
    await save();
    await focusedOn(ROLE("Dee Marsh"));
    expect(await people(device)).toEqual([["going", "saved Dee Marsh"]]);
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
});

describe("someone already there", () => {
  test("a member and a saved person open the roles they have; a name typed before is changed from its row", async () => {
    const dee = entryMember(VISIT.id, "driver", { contactId: DEE.id });
    const device = await open([DEE, dee, judy("driver"), may("driver")]);
    await type("judy");
    await choose("Judy Lark");
    await found(STEP);
    expect(pressed()).toEqual(["driver"]);
    expect(SUBMIT()?.textContent).toBe(sheet.roles.save);
    await userEvent.click(await found(BACK));
    await type("dee");
    await choose("Dee Marsh");
    await found(STEP);
    expect(pressed()).toEqual(["driver"]);
    await userEvent.click(await found(BACK));
    await userEvent.click(await found(ROLE("Aunt May")));
    await found(STEP);
    expect(pressed()).toEqual(["driver"]);
    await press("phoneSupport");
    await save();
    await focusedOn(ROLE("Aunt May"));
    expect((await people(device)).map((row) => row.join("|")).sort()).toEqual(
      [`driver|${JUDY.id}`, "driver|Aunt May", "driver|saved Dee Marsh", "phoneSupport|Aunt May"].sort(),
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

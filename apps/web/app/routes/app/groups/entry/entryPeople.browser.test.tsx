import type { EntryMemberRole } from "@caretook/data/schema";
import type { GroupRole } from "../../../../../test/fixtures";

import { entryMembers as words, listWords } from "@caretook/data/i18n";
import { entryMemberId } from "@caretook/data/schema";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { EntryPeople } from "~/components/members/people";
import { replaceMember, restoreMember, linkMember, unlinkMember } from "~/lib/timeline/entryMembers.sync";
import { openDevice, renderWithDevice } from "../../../../../test/device";
import { entryMember, fx, hoursAgo, newId, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { offersManageCaretakers } from "./entrySectionsWorld";
import * as entryRoute from "./route";

// The people on an entry (`EntryPeople`): the entry page's summary, by role,
// with nothing to change them by (a role taken and given back is
// entryClaims'), and the inline control the dose and vital sheets keep (chips
// by role, adding a member or a typed name, removing with Undo, Gave and
// Measured, who may). The device is offline throughout. Every name is made up.

const ENTRY = "/app/groups/:groupId/entries/:entryId";
const entryUrl = (id: string) => `/app/groups/${TEST_GROUP.id}/entries/${id}`;
const ROSA = fx.user({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a31", name: "Rosa Delgado" });
const IVO = fx.user({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a32", name: "Ivo Marsh" });
const MEMBERS = [ROSA, fx.member({ userId: ROSA.id }), IVO, fx.member({ userId: IVO.id })];
const VISIT = fx.event({ title: "Heart check", occurredAt: hoursAgo(5) });
const NOTE = fx.note({ occurredAt: hoursAgo(3), text: "Quiet morning" });

const open = (url: string, options: Partial<Parameters<typeof renderWithDevice>[0]> = {}) =>
  renderWithDevice({
    route: { path: ENTRY, module: entryRoute },
    url,
    ...options,
    fixtures: [MEMBERS, VISIT, NOTE, options.fixtures ?? []],
  });
type Device = Awaited<ReturnType<typeof open>>;

const { roles, person, add, assign, remove } = words.text;
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");

const REGION = () => document.querySelector<HTMLElement>("[data-entry-people]");
const ADD = () => REGION()?.querySelector<HTMLButtonElement>("[data-add-person]") ?? null;
/** The chips, by role: { driver: ["Rosa Delgado"] }. Avatars' initials are left out. */
const chips = (): Record<string, string[]> =>
  Object.fromEntries(
    // Every part of the people: the sheets' one region, or the page's sections.
    [...document.querySelectorAll<HTMLElement>("[data-entry-people] [data-people-role]")].map((group) => [
      group.dataset.peopleRole ?? "",
      [...group.querySelectorAll<HTMLElement>("li")].map((li) => {
        const copy = li.cloneNode(true) as HTMLElement;
        copy.querySelectorAll("[aria-hidden]").forEach((el) => el.remove());
        return copy.textContent.trim();
      }),
    ]),
  );
const shows = (want: Record<string, string[]>) => expect.poll(chips).toEqual(want);
const roleChoices = () =>
  [...(REGION()?.querySelectorAll(`ul[aria-label="${add.roles}"] button`) ?? [])].map((b) => b.textContent);

const pickRole = async (role: EntryMemberRole) => {
  await userEvent.click(await found(ADD));
  await userEvent.click(
    page
      .getByRole("list", { name: add.roles, exact: true })
      .getByRole("button", { name: roles[role], exact: true }),
  );
  await waitUntil(() => document.activeElement?.matches("[data-person-picker] input") ?? false, "the picker");
};
/** A choice by its name, whatever is said of them after it. */
const option = (name: string) => page.getByRole("option", { name: new RegExp(`^${name}`) });
const addPerson = async (role: EntryMemberRole, typed: string, name: string) => {
  await pickRole(role);
  await userEvent.keyboard(typed);
  await userEvent.click(option(name));
};
const typedOption = (name: string) => fill(assign.add, { name });
const removeButton = (name: string, role: EntryMemberRole) =>
  page.getByRole("button", { name: fill(remove.label, { name, role: roles[role] }), exact: true });
const undo = async (name: string) => {
  const toast = page.getByRole("alertdialog", { name: fill(remove.removed, { name }) });
  await userEvent.click(toast.getByRole("button", { name: "Undo" }));
};
const linkIds = async (device: Device, entryId: string) =>
  (
    await device.query<{ id: string }>(
      "SELECT id FROM timeline_entry_member WHERE entry_id = ? ORDER BY id",
      [entryId],
    )
  ).map((r) => r.id);

const ME = fx.member({ userId: TEST_USER.id, role: "caretaker" });
const me = (role: GroupRole) => ({ ...ME, row: { ...ME.row, role } });
const become = async (device: Device, role: GroupRole) => {
  await device.sync(me(role));
  await device.settle();
};

const VITAL = fx.vital({ occurredAt: hoursAgo(1) });
const ENTRY_OF = { id: VITAL.id, kind: "vital", details: null, createdBy: TEST_USER.id };
const you = fill(person.you, { name: TEST_USER.name });
const openVital = (fixtures: unknown[] = [], role?: GroupRole | null) =>
  renderWithDevice({
    route: {
      path: "/app/groups/:groupId/timeline/vital",
      module: { default: () => <EntryPeople entry={ENTRY_OF} /> },
    },
    url: `/app/groups/${TEST_GROUP.id}/timeline/vital`,
    role,
    fixtures: [MEMBERS, VITAL, ...fixtures] as never,
  });

describe("the page's summary", () => {
  const goingSince = (userId: string, hours: number) =>
    entryMember(VISIT.id, "going", { userId }, { createdAt: hoursAgo(hours) });
  const IVO_GOING = goingSince(IVO.id, 1);
  const ROSA_GOING = goingSince(ROSA.id, 2);
  const ROSA_DRIVER = entryMember(VISIT.id, "driver", { userId: ROSA.id });

  const FORMER_GOING = entryMember(VISIT.id, "phoneSupport", { userId: newId() });
  // An event's With rows read as no role, and a name typed on two devices is one chip.
  const TYPED_TWICE = ["Aunt May", "aunt may"].map((name) =>
    entryMember(VISIT.id, "with", { name }, { createdAt: hoursAgo(0) }),
  );
  const lowered = () => {
    const now = chips();
    return { ...now, going: now.going?.map((name) => name.toLowerCase()) };
  };
  const readOnly = async (device: Device, caretaker: boolean) => {
    await device.settle();
    await expect.poll(lowered).toEqual({
      going: ["ivo marsh", "aunt may"],
      driver: ["Rosa Delgado"],
      phoneSupport: [person.former],
    });
    expect(document.querySelector("[data-entry-people] :is(button, input)")).toBeNull();
    expect(await offersManageCaretakers()).toBe(caretaker);
  };

  test("a caretaker, viewer, easy_helper, easy_viewer: names by role, a person in one and in none under the one, a former member so, a typed name once, with no × and no Add", async () => {
    const device = await open(entryUrl(VISIT.id), {
      role: null,
      fixtures: [me("caretaker"), ROSA_GOING, IVO_GOING, ROSA_DRIVER, FORMER_GOING, TYPED_TWICE],
    });
    await readOnly(device, true);
    for (const role of ["viewer", "easy_helper", "easy_viewer"] as const) {
      await become(device, role);
      await readOnly(device, false);
    }
  });

  test("a saved person's chip opens their page, but for an easy role", async () => {
    const DEE = fx.provider({ name: "Dee Marsh", type: "neighbor" });
    const device = await open(entryUrl(VISIT.id), {
      role: null,
      fixtures: [me("caretaker"), DEE, entryMember(VISIT.id, "driver", { contactId: DEE.id })],
    });
    await shows({ driver: ["Dee Marsh"] });
    const link = () => document.querySelector("[data-people-role=driver] a")?.getAttribute("href") ?? null;
    expect(link()).toBe(`/app/groups/${TEST_GROUP.id}/providers/${DEE.id}`);
    await become(device, "easy_viewer");
    await expect.poll(link).toBeNull();
    await shows({ driver: ["Dee Marsh"] });
  });

  test("a note's With is With", async () => {
    await open(entryUrl(NOTE.id), { fixtures: [entryMember(NOTE.id, "with", { name: "Aunt May" })] });
    await shows({ with: ["Aunt May"] });
  });

  test("nothing with no one on it, for a caretaker and a viewer", async () => {
    const device = await open(entryUrl(VISIT.id), { role: null, fixtures: [me("caretaker")] });
    await expect.element(getByCss("main header [data-region=title]")).toBeVisible();
    await device.settle();
    expect(REGION()).toBeNull();
    await become(device, "viewer");
    expect(REGION()).toBeNull();
  });
});

describe("the inline control (the edit sheets)", () => {
  test("a member added: their chip, the derived row queued, focus back on Add; taken off at once, and Undo puts them back", async () => {
    const device = await openVital();
    await addPerson("assisted", "rosa", "Rosa Delgado");
    await shows({ measured: [you], assisted: ["Rosa Delgado"] });
    const id = entryMemberId(VITAL.id, "assisted", ROSA.id);
    expect(await linkIds(device, VITAL.id)).toEqual([id]);
    expect((await device.queued()).map((w) => `${w.op} ${w.id}`)).toEqual([`PUT ${id}`]);
    await expect.poll(() => document.activeElement === ADD()).toBe(true);

    await userEvent.click(removeButton("Rosa Delgado", "assisted"));
    await shows({ measured: [you] });
    expect(await linkIds(device, VITAL.id)).toEqual([]);
    await undo("Rosa Delgado");
    await shows({ measured: [you], assisted: ["Rosa Delgado"] });
    expect(await linkIds(device, VITAL.id)).toEqual([id]);
  });

  test("a typed name, and several in one role; who's there isn't offered again", async () => {
    await openVital();
    await addPerson("with", "Aunt May", typedOption("Aunt May"));
    await shows({ measured: [you], with: ["Aunt May"] });
    await addPerson("with", "ivo", "Ivo Marsh");
    await shows({ measured: [you], with: ["Aunt May", "Ivo Marsh"] });
    await pickRole("with");
    await expect.element(option("Rosa Delgado")).toBeVisible();
    expect(option("Ivo Marsh").query()).toBeNull();
    await userEvent.keyboard("{Escape}");
    if (document.querySelector("[data-person-picker]")) await userEvent.keyboard("{Escape}");
    await expect.poll(() => document.activeElement === ADD()).toBe(true);
  });

  test("a name typed on two devices is one chip: its × takes off every row, and Undo puts every row back", async () => {
    const twice = ["Aunt May", "aunt may"].map((name) => entryMember(VITAL.id, "with", { name }));
    const device = await openVital(twice);
    await expect.poll(() => chips().with?.length).toBe(1);
    const name = chips().with?.[0] ?? "";
    await userEvent.click(removeButton(name, "with"));
    await shows({ measured: [you] });
    expect(await linkIds(device, VITAL.id)).toEqual([]);
    await undo(name);
    await expect.poll(() => chips().with?.length).toBe(1);
    expect(await linkIds(device, VITAL.id)).toEqual(twice.map((f) => f.id).sort());
  });
});

describe("Gave and Measured (the edit sheets')", () => {
  const CHANGE = () => REGION()?.querySelector<HTMLButtonElement>("[data-change-person]") ?? null;
  const RESET = () => REGION()?.querySelector<HTMLButtonElement>("[data-reset-person]") ?? null;
  const PICKER = () => REGION()?.querySelector("[data-person-picker=measured]") ?? null;
  const onChange = () => expect.poll(() => !!CHANGE() && document.activeElement === CHANGE()).toBe(true);
  const pick = async (typed: string, name: string) => {
    await userEvent.click(await found(CHANGE));
    await waitUntil(() => document.activeElement?.matches("[data-person-picker] input") ?? false, "picker");
    await userEvent.keyboard(typed);
    await userEvent.click(option(name));
  };
  const reset = async () => userEvent.click(await found(RESET));
  const DIALOG = () => REGION()?.querySelector<HTMLDialogElement>("dialog[open]") ?? null;
  const answer = async (name: string) => {
    await found(DIALOG);
    await userEvent.click(page.getByRole("dialog").getByRole("button", { name, exact: true }));
    await expect.poll(DIALOG).toBeNull();
  };
  const lastWrite = async (device: Device, ops = 2) => {
    const crud = ((await device.db.powersync.getCrudBatch(100))?.crud ?? []).slice(-ops);
    expect(new Set(crud.map((c) => c.transactionId)).size).toBe(1);
    return crud.map((c) => c.op);
  };

  test("reads the logger, with Change and no Reset or ×; a member, a new person, then a member replace in one transaction, the picker leaves out who holds it, and Add offers the other roles only", async () => {
    const device = await openVital();
    await shows({ measured: [you] });
    expect(CHANGE()).not.toBeNull();
    expect(RESET()).toBeNull();
    await pick("rosa", "Rosa Delgado");
    await shows({ measured: ["Rosa Delgado"] });
    await onChange();
    expect(REGION()?.querySelector("li button")).toBeNull();
    const rosa = entryMemberId(VITAL.id, "measured", ROSA.id);
    expect(await linkIds(device, VITAL.id)).toEqual([rosa]);
    await pick("Aunt May", typedOption("Aunt May"));
    await shows({ measured: ["Aunt May"] });
    // The new person and their place in one write.
    expect(await lastWrite(device, 3)).toEqual(["PUT", "DELETE", "PUT"]);
    expect(await linkIds(device, VITAL.id)).toHaveLength(1);
    // Its Undo takes back both, and whoever they replaced is there again.
    const saved = page.getByRole("alertdialog", { name: fill(assign.saved, { name: "Aunt May" }) });
    await userEvent.click(saved.getByRole("button", { name: "Undo" }));
    await shows({ measured: ["Rosa Delgado"] });
    expect(await linkIds(device, VITAL.id)).toEqual([rosa]);
    expect(await device.query("SELECT id FROM provider WHERE deleted_at IS NULL")).toEqual([]);
    await pick("ivo", "Ivo Marsh");
    await shows({ measured: ["Ivo Marsh"] });
    expect(await lastWrite(device)).toEqual(["DELETE", "PUT"]);
    // The picker leaves out who holds it, and Escape puts focus back on Change.
    await userEvent.click(await found(CHANGE));
    await expect.element(option("Rosa Delgado")).toBeVisible();
    expect(option("Ivo Marsh").query()).toBeNull();
    await userEvent.keyboard("{Escape}");
    if (PICKER()) await userEvent.keyboard("{Escape}");
    await expect.poll(PICKER).toBeNull();
    await onChange();
    // Add a person offers the other roles only.
    await userEvent.click(await found(ADD));
    await expect.poll(roleChoices).toEqual([roles.assisted, roles.with]);
  });

  test("a typed name and two devices chose apart: all show, any can be chosen, and one Reset (back to the logger) and one Undo do all", async () => {
    const links = [
      entryMember(VITAL.id, "measured", { userId: ROSA.id }),
      entryMember(VITAL.id, "measured", { userId: IVO.id }),
      entryMember(VITAL.id, "measured", { name: "Aunt May" }),
    ];
    const ids = links.map((l) => l.id).sort();
    const device = await openVital(links);
    await expect
      .poll(() => [...(chips().measured ?? [])].sort())
      .toEqual(["Aunt May", "Ivo Marsh", "Rosa Delgado"]);
    const both = listWords(chips().measured ?? []);
    await reset();
    await shows({ measured: [you] });
    expect(RESET()).toBeNull();
    await onChange();
    expect(await linkIds(device, VITAL.id)).toEqual([]);
    await undo(both);
    await expect.poll(() => chips().measured?.length).toBe(3);
    expect(await linkIds(device, VITAL.id)).toEqual(ids);
    await pick("rosa", "Rosa Delgado");
    await shows({ measured: ["Rosa Delgado"] });
  });

  // A blank name asks the same: roundGave.browser.test.tsx.
  test("Reset and Change of a former member ask first, and Reset has no Undo", async () => {
    const name = person.former;
    const link = entryMember(VITAL.id, "measured", { userId: newId() });
    const device = await openVital([link]);
    await shows({ measured: [name] });
    await reset();
    await answer("Cancel");
    await onChange();
    await pick("rosa", "Rosa Delgado");
    await answer("Cancel");
    await onChange();
    expect(await linkIds(device, VITAL.id)).toEqual([link.id]);
    expect(await device.queued()).toEqual([]);

    await reset();
    await answer(remove.confirm);
    await shows({ measured: [you] });
    expect(await linkIds(device, VITAL.id)).toEqual([]);
    const toast = page.getByRole("alertdialog", { name: fill(remove.removed, { name }) });
    await expect.element(toast).toBeVisible();
    expect(toast.getByRole("button", { name: "Undo" }).query()).toBeNull();

    await device.sync([link]);
    await shows({ measured: [name] });
    await pick("rosa", "Rosa Delgado");
    await answer(remove.confirm);
    await shows({ measured: ["Rosa Delgado"] });
    expect(await lastWrite(device)).toEqual(["DELETE", "PUT"]);
  });

  test("viewer, easy_helper, easy_viewer: the name, no controls", async () => {
    const device = await openVital(
      [me("viewer"), entryMember(VITAL.id, "measured", { userId: ROSA.id })],
      null,
    );
    for (const role of ["viewer", "easy_helper", "easy_viewer"] as const) {
      await become(device, role);
      await shows({ measured: ["Rosa Delgado"] });
      expect(REGION()?.querySelector("button, input")).toBeNull();
    }
  });

  test("the writers refuse what the server would, and leave a newer choice alone", async () => {
    const { db } = await openVital();
    const row = {
      id: newId(),
      entry_id: VITAL.id,
      role: "measured",
      user_id: null,
      name: "Judy Lark",
      claimed: 0,
    };
    expect(await replaceMember(db, VITAL.id, "gave", { name: "Judy Lark" })).toMatchObject({ ok: false });
    expect(await replaceMember(db, VITAL.id, "measured", { userId: newId() })).toMatchObject({ ok: false });
    expect(await restoreMember(db, VITAL.id, [{ ...row, name: "" }])).toMatchObject({ ok: false });
    expect(await restoreMember(db, VITAL.id, [{ ...row, user_id: newId(), name: null }])).toMatchObject({
      ok: false,
    });

    const first = await replaceMember(db, VITAL.id, "measured", { name: "Judy Lark" });
    expect(await replaceMember(db, VITAL.id, "measured", { name: "judy lark " })).toEqual(first);
    const judy = first.ok ? first.id : "";
    await unlinkMember(db, [judy]);
    await linkMember(db, VITAL.id, "measured", { userId: IVO.id });
    expect(await restoreMember(db, VITAL.id, [{ ...row, id: judy }])).toEqual({ ok: true });
    await shows({ measured: ["Ivo Marsh"] });
  });

  test.each(["viewer", "easy_helper"] as const)("%s can't replace or restore", async (role) => {
    const { db } = await openDevice({ role, fixtures: [MEMBERS, VITAL] });
    expect(await replaceMember(db, VITAL.id, "measured", { userId: ROSA.id })).toMatchObject({ ok: false });
    expect(await restoreMember(db, VITAL.id, [])).toMatchObject({ ok: false });
  });
});

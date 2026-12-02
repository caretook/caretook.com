import type { EntryMemberRole } from "@caretook/data/schema";
import type { GroupRole } from "../../../../../test/fixtures";

import { entryMembers as words, listWords } from "@caretook/data/i18n";
import { entryMemberId } from "@caretook/data/schema";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { EntryPeople } from "~/components/members/people";
import { replaceMember, restoreMember, linkMember, unlinkMember } from "~/lib/timeline/entryMembers.sync";
import { renderWithDevice } from "../../../../../test/device";
import { entryMember, fx, hoursAgo, newId, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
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

const { roles, person, add, remove } = words.text;
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");

const REGION = () => document.querySelector<HTMLElement>("[data-entry-people]");
const ADD = () => REGION()?.querySelector<HTMLButtonElement>("[data-add-person]") ?? null;
/** The chips, by role: { driver: ["Rosa Delgado"] }. Avatars' initials are left out. */
const chips = (): Record<string, string[]> =>
  Object.fromEntries(
    [...(REGION()?.querySelectorAll<HTMLElement>("[data-people-role]") ?? [])].map((group) => [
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
const option = (name: string) => page.getByRole("option", { name, exact: true });
const addPerson = async (role: EntryMemberRole, typed: string, name: string) => {
  await pickRole(role);
  await userEvent.keyboard(typed);
  await userEvent.click(option(name));
};
const typedOption = (name: string) => fill(add.typed, { name });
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

const VITAL = fx.vital({ occurredAt: hoursAgo(1) });
const ENTRY_OF = { id: VITAL.id, kind: "vital", details: null, createdBy: TEST_USER.id };
const you = fill(person.you, { name: TEST_USER.name });
const openVital = (fixtures: unknown[] = [], role?: GroupRole) =>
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

  test.each(["caretaker", "viewer", "easy_helper", "easy_viewer"] as const)(
    "%s: names by role, a person in two under both, with no × and no Add",
    async (role) => {
      await open(entryUrl(VISIT.id), { role, fixtures: [ROSA_GOING, IVO_GOING, ROSA_DRIVER] });
      await shows({ going: ["Rosa Delgado", "Ivo Marsh"], driver: ["Rosa Delgado"] });
      expect(REGION()?.querySelector("button, input")).toBeNull();
      expect(REGION()?.tabIndex).toBe(-1);
      expect(REGION()?.querySelector("[data-people-role=driver] [data-avatar-color]")).not.toBeNull();
      expect(document.querySelectorAll("[data-people-button]")).toHaveLength(role === "caretaker" ? 1 : 0);
    },
  );

  test("a note's With is With", async () => {
    await open(entryUrl(NOTE.id), { fixtures: [entryMember(NOTE.id, "with", { name: "Aunt May" })] });
    await shows({ with: ["Aunt May"] });
  });

  test("a name typed on two devices is one chip", async () => {
    const twice = ["Aunt May", "aunt may"].map((name) => entryMember(VISIT.id, "with", { name }));
    await open(entryUrl(VISIT.id), { fixtures: twice });
    await expect.poll(() => chips().going?.length).toBe(1);
  });

  test("a former member reads so, greyed", async () => {
    await open(entryUrl(VISIT.id), { fixtures: [entryMember(VISIT.id, "going", { userId: newId() })] });
    await shows({ going: [person.former] });
    expect(REGION()?.querySelector("[data-chip].text-faint")).not.toBeNull();
    expect(REGION()?.querySelector("button")).toBeNull();
  });

  test.each(["caretaker", "viewer"] as const)("%s: nothing with no one on it", async (role) => {
    const device = await open(entryUrl(VISIT.id), { role });
    await expect.element(getByCss("main header [data-region=title]")).toBeVisible();
    await device.settle();
    expect(REGION()).toBeNull();
  });
});

describe("the inline control (the edit sheets)", () => {
  test("a member added: their chip, the derived row queued, focus back on Add", async () => {
    const device = await openVital();
    await addPerson("assisted", "rosa", "Rosa Delgado");
    await shows({ measured: [you], assisted: ["Rosa Delgado"] });
    const id = entryMemberId(VITAL.id, "assisted", ROSA.id);
    expect(await linkIds(device, VITAL.id)).toEqual([id]);
    expect((await device.queued()).map((w) => `${w.op} ${w.id}`)).toEqual([`PUT ${id}`]);
    await expect.poll(() => document.activeElement === ADD()).toBe(true);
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

  test("a member goes at once, and Undo puts them back", async () => {
    const link = entryMember(VITAL.id, "assisted", { userId: ROSA.id });
    const device = await openVital([link]);
    await shows({ measured: [you], assisted: ["Rosa Delgado"] });
    await userEvent.click(removeButton("Rosa Delgado", "assisted"));
    await shows({ measured: [you] });
    expect(await linkIds(device, VITAL.id)).toEqual([]);
    await undo("Rosa Delgado");
    await shows({ measured: [you], assisted: ["Rosa Delgado"] });
    expect(await linkIds(device, VITAL.id)).toEqual([link.id]);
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

  test("a former member reads so, and removing them asks first, as it can't be undone", async () => {
    const link = entryMember(VITAL.id, "with", { userId: newId() });
    const device = await openVital([link]);
    await shows({ measured: [you], with: [person.former] });
    await userEvent.click(removeButton(person.former, "with"));
    expect(await linkIds(device, VITAL.id)).toEqual([link.id]);
    await userEvent.click(page.getByRole("dialog").getByRole("button", { name: remove.confirm }));
    await shows({ measured: [you] });
    expect(await linkIds(device, VITAL.id)).toEqual([]);
    const toast = page.getByRole("alertdialog", { name: fill(remove.removed, { name: person.former }) });
    await expect.element(toast).toBeVisible();
    expect(toast.getByRole("button", { name: "Undo" }).query()).toBeNull();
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
  const lastWrite = async (device: Device) => {
    const crud = ((await device.db.powersync.getCrudBatch(100))?.crud ?? []).slice(-2);
    expect(new Set(crud.map((c) => c.transactionId)).size).toBe(1);
    return crud.map((c) => c.op);
  };

  test("reads the logger, with Change and no Reset or ×; a member, then a typed name, replaces in one transaction", async () => {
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
    expect(await lastWrite(device)).toEqual(["DELETE", "PUT"]);
    expect(await linkIds(device, VITAL.id)).toHaveLength(1);
    await pick("ivo", "Ivo Marsh");
    await shows({ measured: ["Ivo Marsh"] });
    expect(await lastWrite(device)).toEqual(["DELETE", "PUT"]);
  });

  test("the picker leaves out who holds it, and Escape puts focus back on Change", async () => {
    await openVital([entryMember(VITAL.id, "measured", { userId: IVO.id })]);
    await userEvent.click(await found(CHANGE));
    await expect.element(option("Rosa Delgado")).toBeVisible();
    expect(option("Ivo Marsh").query()).toBeNull();
    await userEvent.keyboard("{Escape}");
    if (PICKER()) await userEvent.keyboard("{Escape}");
    await expect.poll(PICKER).toBeNull();
    await onChange();
  });

  test("Reset gives it back to the logger, with Undo", async () => {
    const link = entryMember(VITAL.id, "measured", { name: "Aunt May" });
    const device = await openVital([link]);
    await shows({ measured: ["Aunt May"] });
    await reset();
    await shows({ measured: [you] });
    expect(RESET()).toBeNull();
    await onChange();
    expect(await linkIds(device, VITAL.id)).toEqual([]);
    await undo("Aunt May");
    await shows({ measured: ["Aunt May"] });
    expect(await linkIds(device, VITAL.id)).toEqual([link.id]);
  });

  test("two devices chose apart: both show, either can be chosen, and one Reset and one Undo do both", async () => {
    const links = [ROSA.id, IVO.id].map((userId) => entryMember(VITAL.id, "measured", { userId }));
    const ids = links.map((l) => l.id).sort();
    const device = await openVital(links);
    await expect.poll(() => [...(chips().measured ?? [])].sort()).toEqual(["Ivo Marsh", "Rosa Delgado"]);
    const both = listWords(chips().measured ?? []);
    await reset();
    await shows({ measured: [you] });
    await undo(both);
    await expect.poll(() => chips().measured?.length).toBe(2);
    expect(await linkIds(device, VITAL.id)).toEqual(ids);
    await pick("rosa", "Rosa Delgado");
    await shows({ measured: ["Rosa Delgado"] });
  });

  test.each([
    ["a former member", { userId: newId() }, person.former],
    ["a blank name", { name: "" }, person.someone],
  ])("Reset and Change of %s ask first, and Reset has no Undo", async (_, who, name) => {
    const link = entryMember(VITAL.id, "measured", who);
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

    await pick("rosa", "Rosa Delgado");
    await answer(remove.confirm);
    await shows({ measured: ["Rosa Delgado"] });
    expect(await lastWrite(device)).toEqual(["DELETE", "PUT"]);
    await device.screen.unmount();

    const again = await openVital([link]);
    await shows({ measured: [name] });
    await reset();
    await answer(remove.confirm);
    await shows({ measured: [you] });
    expect(await linkIds(again, VITAL.id)).toEqual([]);
    const toast = page.getByRole("alertdialog", { name: fill(remove.removed, { name }) });
    await expect.element(toast).toBeVisible();
    expect(toast.getByRole("button", { name: "Undo" }).query()).toBeNull();
  });

  test("Add a person offers the other roles only", async () => {
    await openVital();
    await userEvent.click(await found(ADD));
    await expect.poll(roleChoices).toEqual([roles.assisted, roles.with]);
  });

  test.each(["viewer", "easy_helper", "easy_viewer"] as const)("%s: the name, no controls", async (role) => {
    await openVital([entryMember(VITAL.id, "measured", { userId: ROSA.id })], role);
    await shows({ measured: ["Rosa Delgado"] });
    expect(REGION()?.querySelector("button, input")).toBeNull();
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
    const { db } = await renderWithDevice({ element: <p>Device</p>, role, fixtures: [MEMBERS, VITAL] });
    expect(await replaceMember(db, VITAL.id, "measured", { userId: ROSA.id })).toMatchObject({ ok: false });
    expect(await restoreMember(db, VITAL.id, [])).toMatchObject({ ok: false });
  });
});

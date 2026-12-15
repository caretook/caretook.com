import type { Fixture } from "../../../test/fixtures";
import type { GroupRoleRow } from "./groupRoles.sync";
import type { RolesPageRow } from "./rolesPage.sync";

import { ENGLISH, createText, entryMembers, wordsOf } from "@caretook/data/i18n";
import { customRole } from "@caretook/data/domain";
import { GROUP_ROLE_LIMITS, groupRoleId, hereOnlyRoleId } from "@caretook/data/schema";
import { describe, expect, test } from "vitest";
import spanish from "../../../../../packages/data/src/i18n/es/entryMembers";
import { renderWithDevice } from "../../../test/device";
import { fx, groupRole, newId, TEST_GROUP, TEST_USER } from "../../../test/fixtures";
import { roleText } from "./entryMembersText";
import {
  addGroupRole,
  fitsEntry,
  groupRoleFor,
  groupRolesQuery,
  hiddenRolesOf,
  renameGroupRole,
  roleNamesOf,
  rolesOnEntry,
  setRoleHidden,
  useGroupRoles,
} from "./groupRoles.sync";
import { rolesPageQuery } from "./rolesPage.sync";
import { readRows } from "./timeline.sync";

// A group's own roles, on the device: what adding one writes and refuses, what
// a screen reads, and what a typed name is. Every name is made up.

const groupId = TEST_GROUP.id;
const open = async (options: Pick<Parameters<typeof renderWithDevice>[0], "fixtures" | "role"> = {}) => {
  const device = await renderWithDevice({ element: <Roles />, ...options });
  const roles = () => readRows<GroupRoleRow>(device.db, groupRolesQuery(groupId));
  const queued = async () => (await device.queued()).filter((w) => w.type === "group_role");
  return { ...device, roles, queued };
};

const Roles = () => (
  <ul aria-label="Roles">
    {useGroupRoles(groupId).map(({ id, name }) => (
      <li key={id}>{name}</li>
    ))}
  </ul>
);

describe("addGroupRole", () => {
  test("a new name is one row with the derived id, shown at once; again, in any case or spacing, adds none", async () => {
    const { db, roles, queued, screen } = await open();
    const id = groupRoleId(groupId, "Night sitter");
    expect(await addGroupRole(db, { groupId, name: "  Night   sitter " })).toEqual({ ok: true, id });
    await expect.element(screen.getByText("Night sitter")).toBeVisible();
    for (const name of ["Night sitter", "NIGHT  SITTER"])
      expect(await addGroupRole(db, { groupId, name })).toEqual({ ok: true, id });
    expect(await roles()).toEqual([{ id, name: "Night sitter", hidden: 0, entry_id: null }]);
    const writes = await queued();
    expect(writes).toMatchObject([
      {
        op: "PUT",
        id,
        data: {
          group_id: groupId,
          name: "Night sitter",
          created_by: TEST_USER.id,
          updated_by: TEST_USER.id,
        },
      },
    ]);
  });

  test("two adds at once make one row", async () => {
    const { db, roles, queued } = await open();
    await Promise.all(["Cook", "cook"].map((name) => addGroupRole(db, { groupId, name })));
    expect(await roles()).toHaveLength(1);
    expect(await queued()).toHaveLength(1);
  });

  test("a name another device added adds none, and keeps its spelling", async () => {
    const synced = groupRole("Interpreter");
    const { db, roles, queued } = await open({ fixtures: [synced] });
    expect(await addGroupRole(db, { groupId, name: "interpreter" })).toEqual({ ok: true, id: synced.id });
    expect(await roles()).toEqual([{ id: synced.id, name: "Interpreter", hidden: 0, entry_id: null }]);
    expect(await queued()).toEqual([]);
  });

  test("refuses a blank name, one over the limit, and a group the person isn't in", async () => {
    const { db, queued } = await open();
    const longest = "x".repeat(GROUP_ROLE_LIMITS.name);
    for (const name of ["", "   ", `${longest}x`])
      expect(await addGroupRole(db, { groupId, name }), name).toMatchObject({ ok: false });
    expect(await addGroupRole(db, { groupId: newId(), name: "Cook" })).toMatchObject({ ok: false });
    expect(await queued()).toEqual([]);
    expect(await addGroupRole(db, { groupId, name: longest })).toMatchObject({ ok: true });
  });

  test.each(["viewer", "easy_helper", "easy_viewer"] as const)(
    "refuses a %s, a new name and one already there",
    async (role) => {
      const { db, roles, queued } = await open({ role, fixtures: [groupRole("Cook")] });
      for (const name of ["Greeter", "Cook"])
        expect(await addGroupRole(db, { groupId, name }), name).toMatchObject({ ok: false });
      expect(await roles()).toHaveLength(1);
      expect(await queued()).toEqual([]);
    },
  );
});

test("a screen reads the group's own roles A to Z in any case, and no other group's", async () => {
  const { screen } = await open({
    fixtures: [
      groupRole("Interpreter"),
      groupRole("cook"),
      groupRole("Greeter"),
      groupRole("Elsewhere", { groupId: newId() }),
    ],
  });
  await expect.element(screen.getByText("Interpreter")).toBeVisible();
  expect(
    screen
      .getByRole("listitem")
      .elements()
      .map((li) => li.textContent),
  ).toEqual(["cook", "Greeter", "Interpreter"]);
});

describe("groupRoleFor", () => {
  const text = createText({ language: "es", english: [entryMembers] });
  text.addResourceBundle("es", spanish.ns, spanish.text);
  const SPANISH = wordsOf(text, "es");
  const cook: GroupRoleRow = { id: groupRoleId(groupId, "Cook"), name: "Cook", hidden: 0, entry_id: null };

  // Each language's own words for the built-ins.
  describe.each([
    ["English", ENGLISH],
    ["Spanish", SPANISH],
  ] as const)("in %s", (_, words) => {
    const label = (role: Parameters<typeof roleText>[0]) => roleText(role, undefined, words);
    const typed = (kind: "note" | "event", name: string) => groupRoleFor(kind, name, [cook], label);
    const loosely = (name: string) => `  ${name.toUpperCase().replaceAll(" ", "   ")} `;

    test("an event: a built-in it offers is picked, With is Going, and any other doesn't fit", () => {
      for (const role of ["going", "driver", "phoneSupport"] as const)
        for (const name of [label(role), loosely(label(role))])
          expect(typed("event", name), name).toEqual({ type: "builtIn", role });
      expect(typed("event", label("with"))).toEqual({ type: "builtIn", role: "going" });
      for (const role of ["gave", "assisted", "measured"] as const)
        expect(typed("event", loosely(label(role))), role).toEqual({ type: "unfitting" });
    });

    test("a note: With is With, and nothing else fits, a role of the group or a new name neither", () => {
      for (const name of [label("with"), loosely(label("with"))])
        expect(typed("note", name), name).toEqual({ type: "builtIn", role: "with" });
      for (const role of ["going", "driver", "phoneSupport", "gave", "assisted", "measured"] as const)
        expect(typed("note", label(role)), role).toEqual({ type: "unfitting" });
      for (const name of ["  COOK ", "Night Sitter"])
        expect(typed("note", name), name).toEqual({ type: "unfitting" });
    });

    test("an event: a role of the group is picked; any other name is a new role", () => {
      expect(typed("event", "  COOK ")).toEqual({ type: "group", row: cook });
      expect(typed("event", "  Night   Sitter ")).toEqual({ type: "new", name: "Night Sitter" });
      expect(typed("event", "Cooks")).toEqual({ type: "new", name: "Cooks" });
    });

    test("a built-in comes before a role of the group with its name", () => {
      const named = { id: newId(), name: label("driver") };
      expect(groupRoleFor("event", named.name, [named], label)).toEqual({ type: "builtIn", role: "driver" });
    });
  });

  test("a label in another language than the reader's is a new role", () => {
    const label = (role: Parameters<typeof roleText>[0]) => roleText(role, undefined, SPANISH);
    expect(groupRoleFor("event", "Driver", [], label)).toEqual({ type: "new", name: "Driver" });
  });
});

describe("a role for one entry alone (here-only)", () => {
  const event = fx.event({ occurredAt: "2026-03-02T15:00:00.000Z" });
  const note = fx.note({ occurredAt: "2026-03-02T16:00:00.000Z" });
  const hereOnly = (name: string, entryId: string, v: Parameters<typeof groupRole>[1] = {}) =>
    groupRole(name, { id: hereOnlyRoleId(groupId, entryId, name), entryId, ...v });
  const asRow = ({ id, row }: Fixture): GroupRoleRow => ({
    id,
    name: String(row.name),
    hidden: Number(row.hidden ?? 0),
    entry_id: typeof row.entry_id === "string" ? row.entry_id : null,
  });
  const label = (role: Parameters<typeof roleText>[0]) => roleText(role, undefined, ENGLISH);
  const owner = { id: groupId, role: "owner" };

  test("rolesOnEntry keeps the catalog and that entry's own, never another entry's", () => {
    const cook = asRow(groupRole("Cook"));
    const sitter = asRow(hereOnly("Night sitter", event.id));
    const reader = asRow(hereOnly("Reader", note.id));
    const rows = [cook, sitter, reader];
    expect(rolesOnEntry(rows, event.id)).toEqual([cook, sitter]);
    expect(rolesOnEntry(rows, event.id.toUpperCase())).toEqual([cook, sitter]);
    expect(rolesOnEntry(rows, note.id)).toEqual([cook, reader]);
    expect(rolesOnEntry(rows, newId())).toEqual([cook]);
  });

  test("the group's roles read it and name it, it's never hidden, and the Roles page leaves it out", async () => {
    const cook = groupRole("Cook");
    const sitter = hereOnly("Night sitter", event.id, { hidden: 1 });
    const { db, roles, screen } = await open({ fixtures: [event, cook, sitter] });
    await expect.element(screen.getByText("Night sitter")).toBeVisible();
    const rows = await roles();
    expect(rows).toEqual([
      { id: cook.id, name: "Cook", hidden: 0, entry_id: null },
      { id: sitter.id, name: "Night sitter", hidden: 1, entry_id: event.id },
    ]);
    expect(roleNamesOf(rows).get(sitter.id)).toBe("Night sitter");
    expect(hiddenRolesOf(rows, [])).toEqual(new Set());
    const page = await readRows<RolesPageRow>(db, rolesPageQuery(groupId));
    expect(page.map((row) => row.id)).not.toContain(sitter.id);
    expect(page.map((row) => row.name)).toContain("Cook");
  });

  test("a rename onto its name isn't refused; it can't be renamed or hidden itself", async () => {
    const cook = groupRole("Cook");
    const sitter = hereOnly("Night sitter", event.id);
    const { db, roles } = await open({ fixtures: [event, cook, sitter] });
    expect(await renameGroupRole(db, owner, cook.id, "night SITTER", label)).toEqual({ ok: true });
    expect(await renameGroupRole(db, owner, sitter.id, "Sitter", label)).toMatchObject({ ok: false });
    expect(await setRoleHidden(db, owner, customRole(sitter.id), true)).toMatchObject({ ok: false });
    // Both names are the same apart from case, so the query orders them by id;
    // the here-only id comes from the event's random id, either side of Cook's.
    const expected = [
      { id: cook.id, name: "night SITTER", hidden: 0, entry_id: null },
      { id: sitter.id, name: "Night sitter", hidden: 0, entry_id: event.id },
    ].sort((a, b) => (a.id < b.id ? -1 : 1));
    expect(await roles()).toEqual(expected);
  });

  test("groupRoleFor picks a common role (hidden too) first, then this entry's own, else a new one", () => {
    const cook = asRow(groupRole("Cook", { hidden: 1 }));
    const cookHere = asRow(hereOnly("Cook", event.id));
    const sitter = asRow(hereOnly("Night sitter", event.id));
    const rows = [cook, cookHere, sitter];
    const typed = (name: string, entryId?: string) =>
      groupRoleFor("event", name, rows, label, groupId, entryId);
    expect(typed(" cook ", event.id)).toEqual({ type: "group", row: cook });
    expect(typed("NIGHT  sitter", event.id)).toEqual({ type: "group", row: sitter });
    expect(typed("Night sitter", newId())).toEqual({ type: "new", name: "Night sitter" });
    expect(typed("Night sitter")).toEqual({ type: "new", name: "Night sitter" });
  });

  test("fitsEntry: it fits its own entry only", async () => {
    const sitter = hereOnly("Night sitter", event.id);
    const { db } = await open({ fixtures: [event, note, sitter] });
    const role = customRole(sitter.id);
    expect(await fitsEntry(db.drizzle, { id: event.id, kind: "event", groupId }, role)).toBe(true);
    expect(await fitsEntry(db.drizzle, { id: note.id, kind: "note", groupId }, role)).toBe(false);
  });

  test("addGroupRole with an entry writes its row under the derived id, beside the common one", async () => {
    const { db, roles, queued } = await open({ fixtures: [event] });
    const id = hereOnlyRoleId(groupId, event.id, "Night sitter");
    const common = groupRoleId(groupId, "Night sitter");
    expect(await addGroupRole(db, { groupId, name: " Night  sitter", entryId: event.id })).toEqual({
      ok: true,
      id,
    });
    expect(await addGroupRole(db, { groupId, name: "night sitter", entryId: event.id })).toEqual({
      ok: true,
      id,
    });
    expect(await addGroupRole(db, { groupId, name: "Night sitter" })).toEqual({ ok: true, id: common });
    expect(await roles()).toEqual(
      expect.arrayContaining([
        { id, name: "Night sitter", hidden: 0, entry_id: event.id },
        { id: common, name: "Night sitter", hidden: 0, entry_id: null },
      ]),
    );
    expect(await queued()).toMatchObject([
      { op: "PUT", id, data: { group_id: groupId, entry_id: event.id, name: "Night sitter" } },
      { op: "PUT", id: common },
    ]);
  });
});

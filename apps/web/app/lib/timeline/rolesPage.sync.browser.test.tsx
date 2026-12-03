import type { RolesPageRow } from "./rolesPage.sync";

import { customRole } from "@caretook/data/domain";
import { builtInRoleRowId, groupRoleId } from "@caretook/data/schema";
import { expect, test } from "vitest";
import { renderWithDevice } from "../../../test/device";
import { entryMember, entryNeed, fx, groupRole, hoursAgo, newId, TEST_GROUP } from "../../../test/fixtures";
import { rolesPageQuery, useRolesPage } from "./rolesPage.sync";
import { readRows } from "./timeline.sync";

// The Roles page's query: which roles it lists and in what order, who added
// each, whether it's hidden, and how many live entries use it. Every name is
// made up.

const groupId = TEST_GROUP.id;

const Roles = () => (
  <ul aria-label="Roles">
    {useRolesPage(groupId).map(({ id, builtin, name, entries }) => (
      <li key={id}>{`${builtin ?? name}: ${entries}`}</li>
    ))}
  </ul>
);

const open = async (fixtures: Parameters<typeof renderWithDevice>[0]["fixtures"] = []) => {
  const device = await renderWithDevice({ element: <Roles />, fixtures });
  const rows = () => readRows<RolesPageRow>(device.db, rolesPageQuery(groupId));
  return { ...device, rows };
};

const builtInRow = (word: "going" | "driver" | "phoneSupport", label: string, hidden: 0 | 1) =>
  groupRole(label, { id: builtInRoleRowId(groupId, word), builtin: word, hidden });

test("lists Going, Driver and Phone support, then the group's own roles A to Z in any case, and no other group's", async () => {
  const { rows, screen } = await open([
    groupRole("Interpreter"),
    groupRole("cook"),
    groupRole("Greeter"),
    groupRole("Elsewhere", { groupId: newId() }),
  ]);
  await expect.element(screen.getByText("Interpreter: 0")).toBeVisible();
  expect(
    screen
      .getByRole("listitem")
      .elements()
      .map((li) => li.textContent),
  ).toEqual(["going: 0", "driver: 0", "phoneSupport: 0", "cook: 0", "Greeter: 0", "Interpreter: 0"]);
  expect((await rows()).slice(0, 4)).toEqual([
    {
      id: builtInRoleRowId(groupId, "going"),
      role: "going",
      builtin: "going",
      name: null,
      creator: null,
      hidden: 0,
      entries: 0,
    },
    expect.objectContaining({ role: "driver", builtin: "driver", id: builtInRoleRowId(groupId, "driver") }),
    expect.objectContaining({ role: "phoneSupport", builtin: "phoneSupport" }),
    expect.objectContaining({
      id: groupRoleId(groupId, "cook"),
      role: customRole(groupRoleId(groupId, "cook")),
    }),
  ]);
});

test("a group's own role names who added it and whether it's hidden", async () => {
  const sam = fx.person({ name: "Sam Okafor" });
  const { rows } = await open([
    sam,
    groupRole("Interpreter", { createdBy: sam.id, hidden: 1 }),
    groupRole("Cook", { createdBy: newId(), hidden: 0 }),
    groupRole("Greeter", { createdBy: sam.id, hidden: null }),
  ]);
  const own = (await rows()).filter((row) => row.builtin === null);
  expect(own.map(({ name, creator, hidden }) => ({ name, creator, hidden }))).toEqual([
    { name: "Cook", creator: null, hidden: 0 },
    { name: "Greeter", creator: "Sam Okafor", hidden: 0 },
    { name: "Interpreter", creator: "Sam Okafor", hidden: 1 },
  ]);
});

test("a hidden Driver row lists Driver once, hidden, and never as a role of its own", async () => {
  const { rows } = await open([builtInRow("driver", "Driver", 1), builtInRow("going", "Going", 0)]);
  const listed = await rows();
  expect(listed.map(({ role, builtin, name, hidden }) => ({ role, builtin, name, hidden }))).toEqual([
    { role: "going", builtin: "going", name: null, hidden: 0 },
    { role: "driver", builtin: "driver", name: null, hidden: 1 },
    { role: "phoneSupport", builtin: "phoneSupport", name: null, hidden: 0 },
  ]);
});

test("counts live events holding or needing a role, each once; an event's With counts for Going; a note none", async () => {
  const interpreter = groupRole("Interpreter");
  const custom = customRole(interpreter.id);
  const both = fx.event();
  const withOnly = fx.event();
  const note = fx.note();
  const deleted = fx.event({ deletedAt: hoursAgo(1) });
  const elsewhere = fx.event({ groupId: newId() });
  const dose = fx.dose({ medicationId: newId() });
  const { rows, screen } = await open([
    interpreter,
    both,
    withOnly,
    note,
    deleted,
    elsewhere,
    dose,
    // Held and needed on one event: once.
    entryMember(both.id, "driver", { name: "Rosa Lind" }),
    entryNeed(both.id, "driver"),
    entryNeed(both.id, custom),
    entryMember(withOnly.id, "with", { name: "Ines Faro" }),
    // A note's older rows in Phone support or the group's role read as With: not counted.
    entryMember(note.id, "phoneSupport", { name: "Ines Faro" }),
    entryMember(note.id, custom, { name: "Rosa Lind" }),
    entryMember(note.id, "with", { name: "Rosa Lind" }),
    // A deleted entry, another group's, and a kind the page doesn't count.
    entryMember(deleted.id, "driver", { name: "" }),
    entryNeed(deleted.id, "going"),
    entryMember(elsewhere.id, "going", { name: "Tomas Reed" }, { groupId: newId() }),
    entryMember(dose.id, "driver", { name: "Tomas Reed" }),
  ]);
  await expect.element(screen.getByText("Interpreter: 1")).toBeVisible();
  expect(Object.fromEntries((await rows()).map((row) => [row.builtin ?? row.name, row.entries]))).toEqual({
    going: 1,
    driver: 1,
    phoneSupport: 0,
    Interpreter: 1,
  });
});

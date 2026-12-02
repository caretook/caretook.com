import type { EntryMemberRole } from "@caretook/data/schema";
import type { Fixture } from "../../../../../test/fixtures";

import { customRole } from "@caretook/data/domain";
import { entryMembers as words } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { at, entryMember, fx, groupRole, newId, TEST_USER } from "../../../../../test/fixtures";
import { waitUntil } from "../../../../../test/found";
import { chooseEasyMode, openTimeline, rows, rowWith, SAM, setView } from "./timelineWorld";

// The people on a timeline row: one line from one query over the loaded
// window. Nothing for a default Gave or Measured. Every name is made up.

const minutesAgo = (m: number) => at(new Date(Date.now() - m * 60_000));
const VISIT = fx.event({ occurredAt: minutesAgo(5), title: "Eye exam" });
const PILLS = fx.medication({ name: "Lisinopril" });
const CREAM = fx.medication({ name: "Hydrocortisone" });
const VITAL = fx.vital({ occurredAt: minutesAgo(30), readings: [{ type: "heartRate", value: 66 }] });
const DOSE = fx.dose({ occurredAt: minutesAgo(40), medicationId: PILLS.id });
const REFUSED = fx.dose({ occurredAt: minutesAgo(50), medicationId: CREAM.id, status: "refused" });
const BASE = [SAM, VISIT, PILLS, CREAM, VITAL, DOSE, REFUSED];

const { roles, person, line } = words.text;
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");
const part = (role: keyof typeof roles, names: string) => fill(line.role, { role: roles[role], names });

const lineOf = (text: string) => rowWith(text)?.querySelector("[data-people]")?.textContent ?? null;
const shows = (text: string, want: string) => expect.poll(() => lineOf(text)).toBe(want);
const open = async (people: Fixture[], options: Parameters<typeof openTimeline>[0] = {}) => {
  const device = await openTimeline({ ...options, fixtures: [...BASE, ...people] });
  await waitUntil(() => rows().length === 4, "four rows");
  return device;
};

describe("the people line", () => {
  test("on an event, in both looks: a member and a typed name, by role; live", async () => {
    const driver = entryMember(VISIT.id, "driver", { userId: SAM.id });
    const device = await open([driver, entryMember(VISIT.id, "going", { name: "Mark Vale" })]);
    const both = `${part("going", "Mark Vale")} · ${part("driver", "Sam Okafor")}`;
    await shows("Eye exam", both);
    await setView("Full");
    await shows("Eye exam", both);

    // Named on another device.
    await device.sync(entryMember(VISIT.id, "phoneSupport", { userId: TEST_USER.id }));
    await device.settle();
    const you = fill(person.you, { name: TEST_USER.name });
    await shows("Eye exam", `${both} · ${part("phoneSupport", you)}`);
  });

  test("none for a default, or for a Gave naming who logged it", async () => {
    await open([entryMember(DOSE.id, "gave", { userId: TEST_USER.id })]);
    expect(rowWith("Lisinopril")).toBeDefined();
    expect(document.querySelector("[data-people]")).toBeNull();
  });

  test("Given by and Measured by, from a row; a blank name reads Someone", async () => {
    await open([
      entryMember(DOSE.id, "gave", { name: "Mark Vale" }),
      entryMember(VITAL.id, "measured", { name: "" }),
    ]);
    await shows("Lisinopril", fill(line.gave, { names: "Mark Vale" }));
    await shows("66", fill(line.measured, { names: person.someone }));
  });

  test("a refused dose never says who gave it, only who helped", async () => {
    const device = await open([entryMember(REFUSED.id, "gave", { name: "Mark Vale" })]);
    expect(rowWith("Hydrocortisone")).toBeDefined();
    expect(lineOf("Hydrocortisone")).toBeNull();
    await device.sync(entryMember(REFUSED.id, "assisted", { name: "Aunt May" }));
    await device.settle();
    await shows("Hydrocortisone", part("assisted", "Aunt May"));
  });

  test("someone who left reads Former member", async () => {
    await open([entryMember(VISIT.id, "going", { userId: newId() })]);
    await shows("Eye exam", part("going", person.former));
  });

  test("a group's own role by its name, once its name is on the device", async () => {
    const INTERPRETER = groupRole("Interpreter");
    // Built-ins alone are typed on a fixture's row.
    const role = customRole(INTERPRETER.row.id) as string as EntryMemberRole;
    const going = entryMember(VISIT.id, "going", { name: "Mark Vale" });
    const device = await open([going, entryMember(VISIT.id, role, { name: "Judy Lark" })]);
    const named = (name: string) =>
      `${part("going", "Mark Vale")} · ${fill(line.role, { role: name, names: "Judy Lark" })}`;
    await shows("Eye exam", named(roles.unknown));
    await device.sync(INTERPRETER);
    await device.settle();
    await shows("Eye exam", named("Interpreter"));
  });

  test("a viewer and easy mode see it too", async () => {
    const going = entryMember(VISIT.id, "going", { name: "Mark Vale" });
    const viewer = await open([going], { role: "viewer" });
    await shows("Eye exam", part("going", "Mark Vale"));
    await viewer.screen.unmount();
    chooseEasyMode();
    await openTimeline({ fixtures: [...BASE, going] });
    await waitUntil(() => !!document.querySelector("[data-easy-list]"), "the easy view");
    await shows("Eye exam", part("going", "Mark Vale"));
  });
});

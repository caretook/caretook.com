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
const open = async (
  people: Fixture[],
  options: Parameters<typeof openTimeline>[0] = {},
  extra: Fixture[] = [],
  count = 4,
) => {
  const device = await openTimeline({ ...options, fixtures: [...BASE, ...extra, ...people] });
  await waitUntil(() => rows().length === count, `${count} rows`);
  return device;
};

describe("the people line", () => {
  test("on an event, in both looks, by role and live; none for a default or a Gave naming who logged it; Given by and Measured by; a refused dose only says who helped; Former member; a group's own role", async () => {
    const INTERPRETER = groupRole("Interpreter");
    // Built-ins alone are typed on a fixture's row.
    const custom = customRole(INTERPRETER.row.id) as string as EntryMemberRole;
    const FORMER = fx.event({ occurredAt: minutesAgo(6), title: "Dentist" });
    const ROLE = fx.event({ occurredAt: minutesAgo(7), title: "Hearing test" });
    const TABS = fx.medication({ name: "Metformin" });
    const OWN = fx.dose({ occurredAt: minutesAgo(8), medicationId: TABS.id });
    const device = await open(
      [
        entryMember(VISIT.id, "driver", { userId: SAM.id }),
        entryMember(VISIT.id, "going", { name: "Mark Vale" }),
        entryMember(OWN.id, "gave", { userId: TEST_USER.id }),
        entryMember(DOSE.id, "gave", { name: "Mark Vale" }),
        entryMember(VITAL.id, "measured", { name: "" }),
        entryMember(REFUSED.id, "gave", { name: "Mark Vale" }),
        entryMember(FORMER.id, "going", { userId: newId() }),
        entryMember(ROLE.id, "going", { name: "Mark Vale" }),
        entryMember(ROLE.id, custom, { name: "Judy Lark" }),
      ],
      {},
      [TABS, FORMER, ROLE, OWN],
      7,
    );
    const both = `${part("going", "Mark Vale")} · ${part("driver", "Sam Okafor")}`;
    await shows("Eye exam", both);
    // A default dose gives no line; a Gave naming who logged it neither.
    expect(lineOf("Metformin")).toBeNull();
    expect(lineOf("Hydrocortisone")).toBeNull();
    await shows("Lisinopril", fill(line.gave, { names: "Mark Vale" }));
    await shows("66", fill(line.measured, { names: person.someone }));
    await shows("Dentist", part("going", person.former));
    const named = (name: string) =>
      `${part("going", "Mark Vale")} · ${fill(line.role, { role: name, names: "Judy Lark" })}`;
    await shows("Hearing test", named(roles.unknown));
    await setView("Full");
    await shows("Eye exam", both);

    // Named on another device.
    await device.sync(entryMember(VISIT.id, "phoneSupport", { userId: TEST_USER.id }));
    await device.sync(entryMember(REFUSED.id, "assisted", { name: "Aunt May" }));
    await device.sync(INTERPRETER);
    await device.settle();
    const you = fill(person.you, { name: TEST_USER.name });
    await shows("Eye exam", `${both} · ${part("phoneSupport", you)}`);
    await shows("Hydrocortisone", part("assisted", "Aunt May"));
    await shows("Hearing test", named("Interpreter"));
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

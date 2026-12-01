import type { Fixture } from "../../../../../test/fixtures";

import { entryMembers as words } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { at, entryMember, fx, medicationPass, newId, TEST_USER } from "../../../../../test/fixtures";
import { waitUntil } from "../../../../../test/found";
import { openTimeline, SAM, setView } from "./timelineWorld";

// The people on a round's row: its doses' people as one line. Every name is made up.

const ROUND = newId();
const MORNING = medicationPass({ name: "Morning", time: "08:00" });
const PILLS = fx.medication({ name: "Lisinopril" });
const CREAM = fx.medication({ name: "Hydrocortisone" });
const OCCURRED = at(new Date(Date.now() - 5 * 60_000));
const roundDose = (medicationId: string, status = "given", createdBy: string = TEST_USER.id) =>
  fx.dose({
    medicationId,
    occurredAt: OCCURRED,
    createdBy,
    details: JSON.stringify({ medicationId, status, passId: MORNING.id, passLogId: ROUND }),
  });
const FIRST = roundDose(PILLS.id);
const SECOND = roundDose(CREAM.id);

const { roles, person, line } = words.text;
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");
const gave = (...names: string[]) => fill(line.gave, { names: names.join(", ") });
const part = (role: keyof typeof roles, names: string) => fill(line.role, { role: roles[role], names });
const YOU = fill(person.you, { name: TEST_USER.name });

const row = () => document.querySelector<HTMLElement>(`main [data-pass-log="${ROUND}"]`);
const lines = () => [...(row()?.querySelectorAll("[data-people]") ?? [])].map((el) => el.textContent);
const shows = (...want: string[]) => expect.poll(lines).toEqual(want);
/** The names in a Given by line, in either order: two doses of one moment fold in id order. */
const givers = () =>
  (lines()[0] ?? "")
    .replace(fill(line.gave, { names: "" }), "")
    .split(", ")
    .sort();
const open = async (people: Fixture[], doses = [FIRST, SECOND]) => {
  const device = await openTimeline({ fixtures: [SAM, MORNING, PILLS, CREAM, ...doses, ...people] });
  await waitUntil(() => !!row(), "the round's row");
  return device;
};

describe("a round's people line", () => {
  test("the same Gave on both doses, once, in both looks", async () => {
    await open([
      entryMember(FIRST.id, "gave", { name: "Mark Vale" }),
      entryMember(SECOND.id, "gave", { name: "Mark Vale" }),
    ]);
    await shows(gave("Mark Vale"));
    expect(row()?.dataset.look).toBe("condensed");
    await setView("Full");
    await expect.poll(() => row()?.dataset.look).toBe("full");
    await shows(gave("Mark Vale"));
  });

  test("different Gaves: both names", async () => {
    await open([
      entryMember(FIRST.id, "gave", { name: "Mark Vale" }),
      entryMember(SECOND.id, "gave", { userId: SAM.id }),
    ]);
    await expect.poll(givers).toEqual(["Mark Vale", "Sam Okafor"]);
    expect(lines()).toHaveLength(1);
  });

  test("one dose's Gave set, the other left to the logger: both names", async () => {
    await open([entryMember(SECOND.id, "gave", { userId: SAM.id })]);
    await expect.poll(givers).toEqual(["Sam Okafor", YOU].sort());
  });

  test("no line when the logger gave them all, stored or by default; Assisted shows, live", async () => {
    const device = await open([entryMember(FIRST.id, "gave", { userId: TEST_USER.id })]);
    expect(lines()).toEqual([]);

    // Named on another device.
    await device.sync(entryMember(SECOND.id, "assisted", { name: "Aunt May" }));
    await device.settle();
    await shows(part("assisted", "Aunt May"));
  });

  test("a round two people logged names both, as its row shows one avatar", async () => {
    await open([], [FIRST, roundDose(CREAM.id, "given", SAM.id)]);
    await expect.poll(givers).toEqual(["Sam Okafor", YOU].sort());
  });

  test("a blank Gave reads Someone, set on another device", async () => {
    const device = await open([entryMember(FIRST.id, "gave", { name: "" })]);
    await expect.poll(givers).toEqual([person.someone, YOU].sort());
    await device.sync(entryMember(SECOND.id, "gave", { name: " " }));
    await device.settle();
    await shows(gave(person.someone));
  });

  test("a refused dose's hidden Gave isn't named", async () => {
    const refused = roundDose(CREAM.id, "refused");
    await open([entryMember(refused.id, "gave", { name: "Mark Vale" })], [FIRST, refused]);
    expect(lines()).toEqual([]);
  });
});

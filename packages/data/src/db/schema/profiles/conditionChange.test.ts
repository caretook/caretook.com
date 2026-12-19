import { describe, expect, it } from "vitest";
import {
  conditionAddedTime,
  conditionChange,
  conditionChangeDetailsZSchema,
  conditionChangeId,
  conditionEntryZone,
  withManagersChange,
} from "./conditionChange";
import { conditionChangeText, conditionSinceWords } from "./conditionChangeText";
import { changeTimes, medicationChangeId } from "../medications/medication";

const DIABETES = {
  name: "Type 2 diabetes",
  status: "active" as const,
  sinceYear: 2015,
  sinceMonth: null,
  note: "Diet-controlled",
};
const ID = "6f1d3c2a-8b4e-4f7a-9c1d-2e3f4a5b6c7d";

describe("conditionChange", () => {
  it("a new condition is added, with what's set", () => {
    expect(conditionChange(null, DIABETES)).toEqual({
      conditionName: "Type 2 diabetes",
      change: "added",
      after: {
        name: "Type 2 diabetes",
        status: "active",
        sinceYear: 2015,
        sinceMonth: null,
        note: "Diet-controlled",
      },
    });
    expect(
      conditionChange(null, {
        name: "Asthma",
        status: "active",
        sinceYear: null,
        sinceMonth: null,
        note: null,
      }),
    ).toEqual({ conditionName: "Asthma", change: "added", after: { name: "Asthma", status: "active" } });
  });

  it.each([
    {
      field: "name",
      after: { ...DIABETES, name: "Diabetes, type 2" },
      before: { name: "Type 2 diabetes" },
      changed: { name: "Diabetes, type 2" },
    },
    {
      field: "since",
      after: { ...DIABETES, sinceYear: 2014, sinceMonth: 3 },
      before: { sinceYear: 2015, sinceMonth: null },
      changed: { sinceYear: 2014, sinceMonth: 3 },
    },
    {
      field: "note",
      after: { ...DIABETES, note: null },
      before: { note: "Diet-controlled" },
      changed: { note: null },
    },
  ])(
    "an edit to $field is changed, with before and after for it alone",
    ({ field, after, before, changed }) => {
      expect(conditionChange(DIABETES, after)).toEqual({
        conditionName: after.name,
        change: "changed",
        fields: [field],
        before,
        after: changed,
      });
    },
  );

  it("a month alone counts as a since change", () => {
    expect(conditionChange(DIABETES, { ...DIABETES, sinceMonth: 6 })?.fields).toEqual(["since"]);
  });

  it("an edit that changes nothing records nothing (null and undefined are the same)", () => {
    expect(conditionChange(DIABETES, { ...DIABETES })).toBeNull();
    expect(
      conditionChange({ ...DIABETES, note: null }, { ...DIABETES, note: undefined as unknown as null }),
    ).toBeNull();
  });

  it("resolving and reactivating are their own changes, with any edits saved alongside", () => {
    const resolved = { ...DIABETES, status: "resolved" as const };
    expect(conditionChange(DIABETES, resolved)).toEqual({
      conditionName: "Type 2 diabetes",
      change: "resolved",
    });
    expect(conditionChange(resolved, DIABETES)).toEqual({
      conditionName: "Type 2 diabetes",
      change: "reactivated",
    });
    expect(conditionChange(DIABETES, { ...resolved, note: "In remission" })).toEqual({
      conditionName: "Type 2 diabetes",
      change: "resolved",
      fields: ["note"],
      before: { note: "Diet-controlled" },
      after: { note: "In remission" },
    });
  });

  it("builds details the timeline's schema accepts", () => {
    for (const change of [
      conditionChange(null, DIABETES),
      conditionChange(DIABETES, { ...DIABETES, sinceYear: null }),
      conditionChange(DIABETES, { ...DIABETES, status: "resolved" }),
    ])
      expect(conditionChangeDetailsZSchema.safeParse({ conditionId: ID, ...change }).success).toBe(true);
  });
});

describe("conditionChangeId", () => {
  it("is the same for the same save, whatever form the time takes, and differs from a medication's", () => {
    const id = conditionChangeId(ID, "2026-11-17T21:45:25.229Z");
    expect(conditionChangeId(ID.toUpperCase(), "2026-11-17 21:45:25.229000Z")).toBe(id);
    expect(conditionChangeId(ID, "2026-11-17T21:45:25.230Z")).not.toBe(id);
    expect(medicationChangeId(ID, "2026-11-17T21:45:25.229Z")).not.toBe(id);
  });

  it("refuses something that isn't a time", () => {
    expect(() => conditionChangeId(ID, "soon")).toThrow();
  });
});

describe("conditionChangeText", () => {
  const text = (
    before: Parameters<typeof conditionChange>[0],
    after: Parameters<typeof conditionChange>[1],
  ) => conditionChangeText({ conditionId: ID, ...conditionChange(before, after)! });

  it("an add names the condition, with what was set", () => {
    expect(text(null, DIABETES)).toEqual({
      heading: "Added Type 2 diabetes",
      lines: ["Since 2015 · Diet-controlled"],
    });
    expect(
      text(null, { name: "Hip fracture", status: "resolved", sinceYear: 2019, sinceMonth: 3, note: null }),
    ).toEqual({ heading: "Added Hip fracture", lines: ["Resolved · Since March 2019"] });
    expect(
      text(null, { name: "Asthma", status: "active", sinceYear: null, sinceMonth: null, note: null }),
    ).toEqual({ heading: "Added Asthma", lines: [] });
  });

  it("an edit is before → after, field by field", () => {
    expect(text(DIABETES, { ...DIABETES, sinceYear: 2014 })).toEqual({
      heading: "Changed Type 2 diabetes",
      lines: ["Since: 2015 → 2014"],
    });
    expect(text(DIABETES, { ...DIABETES, name: "Diabetes", sinceYear: null, note: "On insulin" })).toEqual({
      heading: "Changed Diabetes",
      lines: ["Name: Type 2 diabetes → Diabetes", "Since: 2015 → none", "Note: Diet-controlled → On insulin"],
    });
  });

  it("a resolve and a reactivate say so", () => {
    const hip = {
      name: "Hip fracture",
      status: "active" as const,
      sinceYear: null,
      sinceMonth: null,
      note: null,
    };
    const resolved = { ...hip, status: "resolved" as const };
    expect(text(hip, resolved)).toEqual({ heading: "Resolved Hip fracture", lines: [] });
    expect(text(resolved, hip)).toEqual({ heading: "Reactivated Hip fracture", lines: [] });
    expect(text(hip, { ...resolved, sinceYear: 2019 })).toEqual({
      heading: "Resolved Hip fracture",
      lines: ["Since: none → 2019"],
    });
  });
});

describe("conditionChange: the end", () => {
  const ENDED = { ...DIABETES, status: "resolved" as const, endYear: 2023, endMonth: 6 };
  const entry = (
    before: Parameters<typeof conditionChange>[0],
    after: Parameters<typeof conditionChange>[1],
  ) => conditionChangeDetailsZSchema.parse({ conditionId: ID, ...conditionChange(before, after) });

  it("resolving with an end records it", () => {
    const details = entry(DIABETES, ENDED);
    expect(details).toMatchObject({
      change: "resolved",
      fields: ["end"],
      before: { endYear: null, endMonth: null },
      after: { endYear: 2023, endMonth: 6 },
    });
    expect(conditionChangeText(details).lines).toEqual(["Ended: none → June 2023"]);
  });

  it("changing only the end, its month alone too, is a change", () => {
    expect(entry(ENDED, { ...ENDED, endYear: 2022 })).toMatchObject({ change: "changed", fields: ["end"] });
    expect(conditionChangeText(entry(ENDED, { ...ENDED, endMonth: null })).lines).toEqual([
      "Ended: June 2023 → 2023",
    ]);
  });

  it("reactivating one records its end cleared, also from a writer that leaves the end out", () => {
    for (const active of [{ ...DIABETES, endYear: null, endMonth: null }, DIABETES]) {
      const details = entry(ENDED, active);
      expect(details).toMatchObject({ change: "reactivated", fields: ["end"] });
      expect(conditionChangeText(details).lines).toEqual(["Ended: June 2023 → none"]);
    }
  });

  it("an unchanged end records nothing, nor does none beside one left out", () => {
    expect(conditionChange(ENDED, { ...ENDED })).toBeNull();
    expect(conditionChange(DIABETES, { ...DIABETES, endYear: null, endMonth: null })).toBeNull();
  });

  it("an add says the end after its since", () => {
    const details = entry(null, { ...ENDED, endMonth: null });
    expect(conditionChangeText(details).lines).toEqual([
      "Resolved · Since 2015 · Ended 2023 · Diet-controlled",
    ]);
  });

  it("an entry stored without an end still parses and reads the same", () => {
    const stored = {
      conditionId: ID,
      conditionName: "Hip fracture",
      change: "resolved",
      fields: ["since"],
      before: { sinceYear: null, sinceMonth: null },
      after: { sinceYear: 2019, sinceMonth: 3 },
    };
    expect(conditionChangeText(conditionChangeDetailsZSchema.parse(stored)).lines).toEqual([
      "Since: none → March 2019",
    ]);
  });
});

describe("conditionSinceWords", () => {
  it("is a year, a month and year, or nothing", () => {
    expect(conditionSinceWords(2015)).toBe("2015");
    expect(conditionSinceWords(2021, 3)).toBe("March 2021");
    expect(conditionSinceWords(2021, 12)).toBe("December 2021");
    expect(conditionSinceWords(null, 3)).toBeNull();
  });
});

// --- Who diagnosed it and who manages it -------------------------------------

const LEE = { id: "6f1d3c2a-8b4e-4f7a-9c1d-2e3f4a5b6d01", name: "Dr. Lee" };
const MOSS = { id: "6f1d3c2a-8b4e-4f7a-9c1d-2e3f4a5b6d02", name: "Dr. Ada Moss" };
const PARK = { id: "6f1d3c2a-8b4e-4f7a-9c1d-2e3f4a5b6d03", name: "Park Clinic" };

describe("conditionChange: providers", () => {
  it("an add records who diagnosed it and who manages it, by name, when set", () => {
    expect(
      conditionChange(null, { ...DIABETES, diagnosedBy: LEE, managedBy: [PARK, MOSS] })?.after,
    ).toMatchObject({ diagnosedBy: "Dr. Lee", managedBy: ["Dr. Ada Moss", "Park Clinic"] });
    const bare = conditionChange(null, { ...DIABETES, diagnosedBy: null, managedBy: [] })?.after;
    expect(bare).not.toHaveProperty("diagnosedBy");
    expect(bare).not.toHaveProperty("managedBy");
  });

  it.each([
    ["added", null, LEE, null, "Dr. Lee"],
    ["removed", LEE, null, "Dr. Lee", null],
    ["replaced", LEE, MOSS, "Dr. Lee", "Dr. Ada Moss"],
  ] as const)("diagnosed by: %s", (_, from, to, before, after) => {
    expect(conditionChange({ ...DIABETES, diagnosedBy: from }, { ...DIABETES, diagnosedBy: to })).toEqual({
      conditionName: "Type 2 diabetes",
      change: "changed",
      fields: ["diagnosedBy"],
      before: { diagnosedBy: before },
      after: { diagnosedBy: after },
    });
  });

  it.each([
    ["added", [LEE], [LEE, MOSS], ["Dr. Lee"], ["Dr. Ada Moss", "Dr. Lee"]],
    ["removed", [LEE, MOSS], [MOSS], ["Dr. Ada Moss", "Dr. Lee"], ["Dr. Ada Moss"]],
    ["replaced", [LEE], [PARK], ["Dr. Lee"], ["Park Clinic"]],
    ["all removed", [LEE], [], ["Dr. Lee"], []],
  ] as const)("managed by: %s", (_, from, to, before, after) => {
    expect(conditionChange({ ...DIABETES, managedBy: from }, { ...DIABETES, managedBy: to })).toEqual({
      conditionName: "Type 2 diabetes",
      change: "changed",
      fields: ["managedBy"],
      before: { managedBy: before },
      after: { managedBy: after },
    });
  });

  it("the same providers in another order, or a renamed one, are no change; an unknown side isn't compared", () => {
    expect(
      conditionChange(
        { ...DIABETES, diagnosedBy: LEE, managedBy: [LEE, MOSS] },
        { ...DIABETES, diagnosedBy: { ...LEE, name: "Dr. Lee Chen" }, managedBy: [MOSS, LEE] },
      ),
    ).toBeNull();
    expect(conditionChange({ ...DIABETES, managedBy: [LEE] }, DIABETES)).toBeNull();
  });

  it("builds details the timeline's schema accepts", () => {
    const change = conditionChange({ ...DIABETES, managedBy: [] }, { ...DIABETES, managedBy: [LEE] });
    expect(conditionChangeDetailsZSchema.safeParse({ conditionId: ID, ...change }).success).toBe(true);
  });
});

describe("withManagersChange", () => {
  const added = { conditionId: ID, ...conditionChange(null, DIABETES)! };
  const noted = {
    conditionId: ID,
    ...conditionChange(DIABETES, { ...DIABETES, note: "Insulin at night" })!,
  };

  it("folds one save's links into an add's after", () => {
    const one = withManagersChange(added, [], ["Dr. Lee"])!;
    const two = withManagersChange(one, ["Dr. Lee"], ["Dr. Lee", "Dr. Ada Moss"])!;
    expect(two.after?.managedBy).toEqual(["Dr. Ada Moss", "Dr. Lee"]);
    expect(two.fields).toBeUndefined();
    expect(withManagersChange(two, ["Dr. Lee", "Dr. Ada Moss"], ["Dr. Ada Moss", "Dr. Lee"])).toBeNull();
  });

  it("folds into an edit's entry, keeping the managers from before the save's first link", () => {
    const one = withManagersChange(noted, ["Dr. Lee"], [])!;
    const two = withManagersChange(one, [], ["Park Clinic"])!;
    expect(two).toMatchObject({
      change: "changed",
      fields: ["note", "managedBy"],
      before: { note: "Diet-controlled", managedBy: ["Dr. Lee"] },
      after: { note: "Insulin at night", managedBy: ["Park Clinic"] },
    });
    expect(conditionChangeDetailsZSchema.safeParse(two).success).toBe(true);
  });

  it("drops the managers again when a save ends where it started", () => {
    const one = withManagersChange(noted, ["Dr. Lee"], [])!;
    const back = withManagersChange(one, [], ["Dr. Lee"])!;
    expect(back.fields).toEqual(["note"]);
    expect(back.before).not.toHaveProperty("managedBy");
  });
});

describe("conditionChangeText: providers", () => {
  it("an add names who diagnosed and who manages it", () => {
    const details = {
      conditionId: ID,
      ...conditionChange(null, { ...DIABETES, diagnosedBy: LEE, managedBy: [LEE, PARK] })!,
    };
    expect(conditionChangeText(details).lines).toEqual([
      "Since 2015 · Diet-controlled · Diagnosed by Dr. Lee · Managed by Dr. Lee, Park Clinic",
    ]);
  });

  it("an edit is before → after, none for nobody", () => {
    const details = {
      conditionId: ID,
      ...conditionChange(
        { ...DIABETES, diagnosedBy: null, managedBy: [LEE] },
        { ...DIABETES, diagnosedBy: MOSS, managedBy: [LEE, PARK] },
      )!,
    };
    expect(conditionChangeText(details)).toEqual({
      heading: "Changed Type 2 diabetes",
      lines: ["Diagnosed by: none → Dr. Ada Moss", "Managed by: Dr. Lee → Dr. Lee, Park Clinic"],
    });
  });
});

describe("conditionAddedTime: the device and the server", () => {
  const LA = "America/Los_Angeles";
  // The device dates its copy from its own clock and its copy of the recipient's zone;
  // the server from the device's time capped at its own clock, in the recipient's zone.
  const onDevice = (
    since: { sinceYear: number; sinceMonth: number },
    now: string,
    zone: string | null,
    deviceZone = LA,
  ) => conditionAddedTime(since, now, conditionEntryZone(zone, deviceZone));
  const onServer = (
    since: { sinceYear: number; sinceMonth: number },
    deviceNow: string,
    serverNow: string,
    zone = LA,
  ) => conditionAddedTime(since, changeTimes(deviceNow, new Date(serverNow)), zone);

  it("date a since that began on the device's day the same, with its clock ahead of the server's across a month's edge", () => {
    // 00:10 on 1 December in Los Angeles on the device; 23:50 on 30 November on the server.
    const since = { sinceYear: 2026, sinceMonth: 12 };
    const deviceNow = "2026-12-01T08:10:00.000000Z";
    expect(onDevice(since, deviceNow, LA)).toBe("2026-12-01T08:00:00.000Z");
    expect(onServer(since, deviceNow, "2026-12-01T07:50:00.000Z")).toBe("2026-12-01T08:00:00.000Z");
  });

  it("date it the same when the device's copy of the recipient has no zone yet", () => {
    const since = { sinceYear: 2024, sinceMonth: 3 };
    const now = "2026-12-08T05:30:00.000000Z";
    for (const zone of [null, ""])
      expect(onDevice(since, now, zone)).toBe(onServer(since, now, "2026-12-08T05:30:00.000Z"));
  });

  it("date it in the recipient's zone on a device in another; without the recipient's, in the device's", () => {
    // 19:30 on 1 December in Auckland on the device; 00:30 that day in Chicago, the recipient's.
    const since = { sinceYear: 2026, sinceMonth: 12 };
    const now = "2026-12-01T06:30:00.000000Z";
    const CHICAGO = "America/Chicago";
    const server = onServer(since, now, "2026-12-01T06:30:00.000Z", CHICAGO);
    expect(server).toBe("2026-12-01T06:00:00.000Z");
    expect(onDevice(since, now, CHICAGO, "Pacific/Auckland")).toBe(server);
    // Midnight in Auckland, 30 November in Chicago: shown until the server's row, under
    // the same id, syncs over it (conditionChange.int.test.ts).
    expect(onDevice(since, now, null, "Pacific/Auckland")).toBe("2026-11-30T11:00:00.000Z");
  });
});

describe("conditionAddedTime: a device clock far ahead", () => {
  it("never dates the server's 'added' entry after the server's now", () => {
    // The device thinks it is a year ahead and adds a since in that future month.
    const serverNow = "2026-12-09T18:00:00.000Z";
    const saved = changeTimes("2027-12-09T18:00:00.000000Z", new Date(serverNow));
    const stored = conditionAddedTime({ sinceYear: 2027, sinceMonth: 12 }, saved, "America/Los_Angeles");
    expect(new Date(stored).getTime()).toBeLessThanOrEqual(new Date(serverNow).getTime());
  });
});

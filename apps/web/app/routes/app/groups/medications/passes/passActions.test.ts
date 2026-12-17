import { describe, expect, it } from "vitest";
import { changedForm, passActionFromForm, shownInForm } from "./passActions";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
};

describe("passActionFromForm", () => {
  it("reads each intent", () => {
    expect(passActionFromForm(form({ intent: "create", name: "Noon", time: " 12:00 " }))).toEqual({
      intent: "create",
      name: "Noon",
      time: "12:00",
    });
    expect(passActionFromForm(form({ intent: "update", passId: "p", name: "Lunch", time: "12:30" }))).toEqual(
      {
        intent: "update",
        passId: "p",
        name: "Lunch",
        time: "12:30",
      },
    );
    const members = form({ intent: "update", passId: "p" });
    for (const id of ["a", "b"]) members.append("addMedication", id);
    members.append("removeMedication", "c");
    expect(passActionFromForm(members)).toEqual({
      intent: "update",
      passId: "p",
      medications: { add: ["a", "b"], remove: ["c"] },
    });
    expect(passActionFromForm(form({ intent: "remove", passId: "p" }))).toEqual({
      intent: "remove",
      passId: "p",
    });
  });

  it("reads as needed's limits, keeping a typed time and leaving out an empty one", () => {
    const asNeeded = { intent: "create", name: "Kit", timing: "asNeeded", time: "09:00" };
    expect(passActionFromForm(form({ ...asNeeded, maxPerDay: "4", minHours: "4" }))).toEqual({
      intent: "create",
      name: "Kit",
      time: "09:00",
      timing: { type: "asNeeded", maxPerDay: 4, minMinutes: 240 },
    });
    expect(passActionFromForm(form({ ...asNeeded, time: "", maxPerDay: "", minHours: "" }))).toEqual({
      intent: "create",
      name: "Kit",
      timing: { type: "asNeeded" },
    });
    expect(passActionFromForm(form({ ...asNeeded, maxPerDay: "lots" }))).toHaveProperty(
      "timing.maxPerDay",
      Number.NaN,
    );
  });

  it("refuses anything else", () => {
    expect(passActionFromForm(form({ intent: "remove" }))).toBeNull();
    expect(passActionFromForm(form({ intent: "move", passId: "p", direction: "up" }))).toBeNull();
    expect(passActionFromForm(form({ intent: "rename", passId: "p" }))).toBeNull();
    expect(passActionFromForm(form({}))).toBeNull();
  });
});

describe("changedForm", () => {
  const ZONE = "America/Los_Angeles";
  const clock = { intent: "update", passId: "p", name: "Noon", timing: "clock", time: "12:00" };
  const interval = {
    ...clock,
    timing: "interval",
    time: "",
    everyHours: "4",
    intervalFrom: "given",
    startsAt: "2027-06-09T11:00:00.000Z",
    nextDoseAt: "2027-06-09T12:10",
  };
  const asked = (opened: Record<string, string>, now: Record<string, string>, zone = ZONE) =>
    passActionFromForm(changedForm(form({ ...opened, ...now }), shownInForm(form(opened), ZONE), zone));
  const nothing = { intent: "update", passId: "p" };

  it.each([
    ["nothing typed", clock, {}],
    ["the name with spaces", clock, { name: " Noon " }],
    ["fields the other choice hides", clock, { everyHours: "6", nextDoseAt: "2027-06-09T14:00" }],
    ["an interval's hidden time", interval, { time: "12:15" }],
    ["the same hours written otherwise", interval, { everyHours: "04" }],
    ["the shown next dose typed again", interval, { startsAt: "2027-06-09T19:10:00.000Z" }],
  ])("sends neither name nor timing: %s", (_, opened, now) => {
    expect(asked(opened, now)).toEqual(nothing);
  });

  it("compares as needed by its limits, not its hidden time", () => {
    const asNeeded = { ...clock, timing: "asNeeded", maxPerDay: "4", minHours: "" };
    expect(asked(asNeeded, { time: "13:00", everyHours: "6" })).toEqual(nothing);
    expect(asked(asNeeded, { minHours: "4" })).toHaveProperty("timing", {
      type: "asNeeded",
      maxPerDay: 4,
      minMinutes: 240,
    });
    expect(asked(clock, { timing: "asNeeded" })).toHaveProperty("timing", { type: "asNeeded" });
  });

  it("reads the next dose as a moment, whatever the zone", () => {
    expect(asked(interval, { nextDoseAt: "2027-06-10T04:10" }, "Asia/Tokyo")).toEqual(nothing);
    expect(asked(interval, {}, "Asia/Tokyo")).toHaveProperty("timing.type", "interval");
  });

  it("sends only what changed: the name, or the time and timing together", () => {
    expect(asked(clock, { name: "Lunch" })).toEqual({ ...nothing, name: "Lunch" });
    expect(asked(clock, { name: "" })).toEqual({ ...nothing, name: "" });
    expect(asked(clock, { time: "12:30" })).toEqual({ ...nothing, time: "12:30", timing: null });
    expect(asked(interval, { timing: "clock" })).toEqual({ ...nothing, time: "", timing: null });
  });

  it.each([
    ["hours", { everyHours: "3" }],
    ["no hours", { everyHours: "" }],
    ["anchor", { intervalFrom: "due" }],
    ["next dose", { nextDoseAt: "2027-06-09T12:15" }],
    ["no next dose", { nextDoseAt: "" }],
  ])("sends the whole timing when an interval's field changed: %s", (_, now) => {
    const action = asked(interval, now);
    expect(action).toHaveProperty("timing.startsAt", interval.startsAt);
    expect(action).not.toHaveProperty("name");
  });
});

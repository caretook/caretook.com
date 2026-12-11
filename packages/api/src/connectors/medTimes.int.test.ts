import {
  careGroupService,
  getDb,
  medicationPassService,
  medicationService,
  normalizeSchedule,
  scheduleHasPass,
} from "@caretook/data";
import { describe, expect, it } from "vitest";
// The app's own builders (pure, no React): the link must be the path the app routes.
import { appUrls } from "../../../../apps/web/app/lib/app-shell/appUrls";
import { createGroup, createUser, ok } from "../../../data/test/fixtures";
import {
  callTool,
  connectAssistant,
  enablePasswordSignIn,
  mcpHandler,
  mcpPost,
  textOf,
  TEST_ORIGIN,
  toolRequest,
} from "./testing";

// list_med_times, add_med_time and update_med_time through /mcp with tokens
// from the real OAuth dance: a Med time listed with its medication count, a
// retime's one move entry with its medications following, a rename's none, a
// timing change refused at `timing` while a medication has other times, the
// service's name and count limits, a timing out of range at the tool's own
// field, and the grant's limits. All data is
// fictional.

const handler = mcpHandler();
const byId = (id: string) => ({ id: { type: "eq" as const, value: id } });

type Listed = {
  id: string;
  name: string;
  time: string;
  timingKind: string;
  medications: number;
  timingText: string | null;
};

const world = async () => {
  const owner = await createUser("owner");
  const caretaker = await createUser("caretaker");
  for (const who of [owner, caretaker]) await enablePasswordSignIn(who.user.id);
  const { group } = await createGroup(owner, [{ user: caretaker.user, role: "caretaker" }]);
  // The caretaker's other group: its Med times are never this connection's to change.
  const { group: other } = await createGroup(caretaker);
  ok(await careGroupService.update(owner.ctx, { filter: byId(group.id), data: { connectorsEnabled: true } }));
  const [morning, evening] = ok(await medicationPassService.list(owner.ctx, { groupId: group.id })).data;
  const [elsewhere] = ok(await medicationPassService.list(caretaker.ctx, { groupId: other.id })).data;
  if (!morning || !evening || !elsewhere) throw new Error("no default Med times");
  const connect = async (scope: "read" | "readWrite" = "readWrite") =>
    (await connectAssistant({ email: caretaker.user.email, groupId: group.id, scope })).tokens.access_token;
  const medicate = async (name: string, slots: { passId: string }[]) =>
    ok(
      await medicationService.create(owner.ctx, {
        groupId: group.id,
        name,
        strength: "10 mg",
        schedule: { type: "scheduled", slots },
      }),
    )!;
  const moves = () =>
    getDb().query.timelineEntrySchema.findMany({
      where: (t, { and, eq }) => and(eq(t.groupId, group.id), eq(t.kind, "medicationChange")),
    });
  const passes = async () => ok(await medicationPassService.list(owner.ctx, { groupId: group.id })).data;
  return { owner, caretaker, group, morning, evening, elsewhere, connect, medicate, moves, passes };
};

const listed = async (token: string) =>
  (await callTool(handler, token, "list_med_times")).structuredContent.medTimes as Listed[];

describe("Med time tools", () => {
  it("adds a Med time at 08:00 that lists with its medication count, and links to the app's page", async () => {
    const w = await world();
    const token = await w.connect();
    const added = await callTool(handler, token, "add_med_time", { name: "Early", time: "07:00" });
    expect(added.isError).toBeFalsy();
    const url = `${TEST_ORIGIN}${appUrls.medicationPasses(w.group.id)}`;
    expect(textOf(added)).toContain(url);

    const withDose = await callTool(handler, token, "add_med_time", { name: "Wake", time: "08:00" });
    const wakeId = (withDose.structuredContent.medTime as Listed).id;
    await w.medicate("Metformin", [{ passId: wakeId }]);

    const all = await listed(token);
    expect(all.map((p) => [p.name, p.time])).toEqual([
      ["Early", "07:00"],
      ["Morning", "08:00"],
      ["Wake", "08:00"],
      ["Evening", "20:00"],
    ]);
    expect(all.find((p) => p.name === "Wake")).toMatchObject({ medications: 1, timingKind: "clock" });
    expect(all.find((p) => p.name === "Early")?.medications).toBe(0);
  });

  it("writes one move entry for a retime and the medications follow; a rename writes none", async () => {
    const w = await world();
    const token = await w.connect();
    const medication = await w.medicate("Metformin", [{ passId: w.morning.id }]);
    // The medication's own "started" entry is there already.
    const before = (await w.moves()).length;

    const renamed = await callTool(handler, token, "update_med_time", {
      medTimeId: w.morning.id,
      name: "Breakfast",
    });
    expect(renamed.isError).toBeFalsy();
    expect(await w.moves()).toHaveLength(before);

    const retimed = await callTool(handler, token, "update_med_time", {
      medTimeId: w.morning.id,
      time: "09:30",
    });
    expect(retimed.isError).toBeFalsy();
    expect(await w.moves()).toHaveLength(before + 1);

    const after = (await listed(token)).find((p) => p.id === w.morning.id);
    expect(after).toMatchObject({ name: "Breakfast", time: "09:30", medications: 1 });
    // The medication names the Med time, so it moved with it.
    const stored = ok(await medicationService.getById(w.owner.ctx, medication.id))!;
    const schedule = normalizeSchedule(stored.schedule);
    expect(schedule && scheduleHasPass(schedule, w.morning.id)).toBe(true);
  });

  it("refuses a change to every few hours at timing while a medication in it has another time, changing nothing", async () => {
    const w = await world();
    const token = await w.connect();
    await w.medicate("Metformin", [{ passId: w.morning.id }, { passId: w.evening.id }]);
    const before = (await w.moves()).length;

    const refused = await callTool(handler, token, "update_med_time", {
      medTimeId: w.morning.id,
      timing: { everyHours: 4, from: "due" },
    });
    expect(refused.isError).toBe(true);
    expect(refused.structuredContent.error).toMatchObject({
      issues: [{ path: "timing", message: expect.stringContaining("Metformin") as unknown }],
    });
    expect((await listed(token)).find((p) => p.id === w.morning.id)).toMatchObject({
      timingKind: "clock",
      time: "08:00",
    });
    expect(await w.moves()).toHaveLength(before);

    // Back to a clock time, and an as-needed timing on a Med time of its own, both work.
    const own = await callTool(handler, token, "add_med_time", {
      name: "Rescue",
      time: "12:00",
      timing: { asNeeded: { maxPerDay: 3, minHoursBetween: 4 } },
    });
    expect(own.isError).toBeFalsy();
    expect(own.structuredContent.medTime).toMatchObject({
      timingKind: "asNeeded",
      maxPerDay: 3,
      minHoursBetween: 4,
    });
    const clock = await callTool(handler, token, "update_med_time", {
      medTimeId: (own.structuredContent.medTime as Listed).id,
      timing: null,
    });
    expect(clock.structuredContent.medTime).toMatchObject({ timingKind: "clock", maxPerDay: null });
  });

  it("refuses a taken name and a ninth Med time at their fields", async () => {
    const w = await world();
    const token = await w.connect();
    const taken = await callTool(handler, token, "add_med_time", { name: "morning", time: "10:00" });
    expect(taken.isError).toBe(true);
    expect(taken.structuredContent.error).toMatchObject({ issues: [{ path: "name" }] });

    for (let n = 3; n <= 8; n++)
      expect(
        (await callTool(handler, token, "add_med_time", { name: `Extra ${n}`, time: "10:00" })).isError,
      ).toBeFalsy();
    const ninth = await callTool(handler, token, "add_med_time", { name: "Ninth", time: "11:00" });
    expect(ninth.isError).toBe(true);
    expect(ninth.structuredContent.error).toMatchObject({ issues: [{ path: "name" }] });
    expect(await w.passes()).toHaveLength(8);
  });

  it("refuses an out-of-range timing at the tool's own field, adding nothing", async () => {
    const w = await world();
    const token = await w.connect();
    const refused = await callTool(handler, token, "add_med_time", {
      name: "Too often",
      time: "10:00",
      timing: { everyHours: 0, from: "due" },
    });
    expect(refused.isError).toBe(true);
    expect(refused.structuredContent.error).toMatchObject({ issues: [{ path: "timing.everyHours" }] });
    expect(await w.passes()).toHaveLength(2);
  });

  it("lists on a read grant but can't add, and refuses another group's Med time", async () => {
    const w = await world();
    const reader = await w.connect("read");
    expect(await listed(reader)).toHaveLength(2);
    const add = await mcpPost(handler, reader, toolRequest("add_med_time", { name: "Nope", time: "10:00" }));
    expect(add.status).toBe(403);
    expect(await w.passes()).toHaveLength(2);

    const token = await w.connect();
    const foreign = await callTool(handler, token, "update_med_time", {
      medTimeId: w.elsewhere.id,
      name: "Hijacked",
    });
    expect(foreign.isError).toBe(true);
    expect(ok(await medicationPassService.getById(w.caretaker.ctx, w.elsewhere.id))).toMatchObject({
      name: w.elsewhere.name,
    });
  });
});

import {
  assistantActionService,
  careGroupService,
  entryEventService,
  getDb,
  isError,
  medicationPassService,
  medicationService,
  timelineEntryService,
} from "@caretook/data";
import { addDays, dayInZone, zonedInstant } from "@caretook/data/domain";
import { beforeAll, describe, expect, it } from "vitest";
import { createGroup, createUser, ok } from "../../../data/test/fixtures";
import { callTool, connectAssistant, enablePasswordSignIn, mcpHandler, textOf } from "./testing";

// Linking what an assistant adds to events through /mcp: the seven tools'
// `eventIds`, a dose already logged left unlinked (and said so), the events
// refused before anything is added, a member who can't write, and
// list_timeline's `eventId`. The tests share one world and tell their entries
// apart by their own events and times. All data is fictional.

const handler = mcpHandler();
const LA = "America/Los_Angeles";
// eslint-disable-next-line caretook/no-wall-clock -- the connector's own clock is real
const TODAY = dayInZone(new Date(), LA);
const day = (n: number) => addDays(TODAY, n);
const at = (d: string, time: string) => zonedInstant(d, time, LA).toISOString();

const world = async () => {
  const owner = await createUser("owner");
  const viewer = await createUser("viewer");
  await enablePasswordSignIn(owner.user.id);
  const { group, recipient } = await createGroup(owner, [{ user: viewer.user, role: "viewer" }]);
  ok(
    await careGroupService.update(owner.ctx, {
      filter: { id: { type: "eq", value: group.id } },
      data: { connectorsEnabled: true },
    }),
  );
  const passes = ok(await medicationPassService.list(owner.ctx, { groupId: group.id })).data;
  const morning = passes.find((p) => p.name === "Morning")!;
  const evening = passes.find((p) => p.name === "Evening")!;
  const metformin = ok(
    await medicationService.create(
      owner.ctx,
      {
        groupId: group.id,
        name: "Metformin",
        strength: "500 mg",
        dose: "1 tablet",
        type: "prescription",
        schedule: { type: "scheduled", slots: [{ passId: morning.id }, { passId: evening.id }] },
      } as never,
      { changedAt: at(day(-30), "07:00") },
    ),
  )!;
  // Taken for weeks: the due-dose core gives no slots before the day it was added.
  await getDb().$client.query(`UPDATE medication SET created_at = $1 WHERE id = $2`, [
    at(day(-30), "07:00"),
    metformin.id,
  ]);
  const entry = async (groupId: string, kind: "event" | "note", title: string, occurredAt: string) =>
    ok(await timelineEntryService.create(owner.ctx, { groupId, kind, title, occurredAt, timeZone: LA }))!;
  // An ER visit past list_timeline's default window, and a check-up after it.
  const er = await entry(group.id, "event", "ER visit", at(day(-120), "14:00"));
  const checkUp = await entry(group.id, "event", "Check-up", at(day(-20), "09:00"));
  const triage = await entry(group.id, "note", "What the triage nurse said", at(day(-120), "15:00"));
  const gone = await entry(group.id, "event", "Cancelled clinic", at(day(-10), "10:00"));
  ok(await timelineEntryService.remove(owner.ctx, gone.id));
  const { group: other } = await createGroup(owner, []);
  const elsewhere = await entry(other.id, "event", "Other family's visit", at(day(-5), "10:00"));
  const { tokens } = await connectAssistant({
    email: owner.user.email,
    groupId: group.id,
    clientName: "Test Claude",
  });
  const call = (name: string, args: Record<string, unknown>) =>
    callTool(handler, tokens.access_token, name, args);
  const eventsOf = async (entryIds: readonly string[]) => {
    const found = ok(await entryEventService.eventsOf(owner.ctx, entryIds));
    return entryIds.map((id) => found.get(id) ?? []);
  };
  const count = async () =>
    ok(await timelineEntryService.list(owner.ctx, { groupId: group.id, limit: 200 })).data.length;
  return {
    owner,
    viewer,
    group,
    recipient,
    morning,
    evening,
    metformin,
    er,
    checkUp,
    triage,
    gone,
    elsewhere,
    call,
    eventsOf,
    count,
  };
};

let w: Awaited<ReturnType<typeof world>>;
beforeAll(async () => {
  w = await world();
}, 30_000);

const idsIn = (result: Awaited<ReturnType<typeof w.call>>) => {
  expect(result.isError, textOf(result)).toBeUndefined();
  return result.structuredContent.entryIds as string[];
};

describe("event links through /mcp", { timeout: 30_000 }, () => {
  it("each of the seven tools links what it adds to every event named", async () => {
    const both = [w.er.id, w.checkUp.id];
    const near = at(day(-120), "16:00");
    const added = [
      idsIn(
        await w.call("log_vitals", {
          readings: [{ type: "heartRate", value: 104 }],
          occurredAt: near,
          eventIds: both,
        }),
      ),
      idsIn(await w.call("log_symptom", { name: "Chest tightness", occurredAt: near, eventIds: both })),
      idsIn(
        await w.call("add_note", { text: "Discharged with a follow-up.", occurredAt: near, eventIds: both }),
      ),
      idsIn(
        await w.call("add_lab_results", {
          title: "Troponin",
          results: [{ name: "Troponin I", value: 0.01, unit: "ng/mL" }],
          occurredAt: near,
          eventIds: both,
        }),
      ),
      idsIn(
        await w.call("log_dose", {
          medicationId: w.metformin.id,
          status: "given",
          occurredAt: at(day(-2), w.morning.time),
          eventIds: both,
        }),
      ),
      idsIn(await w.call("give_pass", { passId: w.evening.id, eventIds: both })),
    ];
    expect(added.map((ids) => ids.length)).toEqual([1, 1, 1, 1, 1, 1]);
    const expected = [w.er.id, w.checkUp.id].sort();
    for (const events of await w.eventsOf(added.flat())) expect([...events].sort()).toEqual(expected);

    const sheet = await w.call("log_past_doses", {
      marks: [{ medicationId: w.metformin.id, day: day(-3), time: w.morning.time, status: "given" }],
      eventIds: [w.checkUp.id],
    });
    const [result] = sheet.structuredContent.results as { outcome: string; entryId: string }[];
    expect(result?.outcome).toBe("add");
    expect(await w.eventsOf([result!.entryId])).toEqual([[w.checkUp.id]]);
  });

  it("leaves a dose already logged as it was, unlinked, and says so", async () => {
    const dose = { medicationId: w.metformin.id, status: "given", occurredAt: at(day(-1), w.morning.time) };
    const [first] = idsIn(await w.call("log_dose", dose));
    const again = await w.call("log_dose", { ...dose, eventIds: [w.checkUp.id] });
    expect(again.structuredContent).toMatchObject({ alreadyThere: true, eventIds: [] });
    expect(textOf(again)).toMatch(/Not linked to the event/);
    expect(await w.eventsOf([first!])).toEqual([[]]);

    // A sheet's mark for it too.
    const sheet = await w.call("log_past_doses", {
      marks: [{ medicationId: w.metformin.id, day: day(-1), time: w.morning.time, status: "given" }],
      eventIds: [w.checkUp.id],
    });
    expect((sheet.structuredContent.results as { outcome: string }[])[0]?.outcome).toBe("alreadyLogged");
    expect(textOf(sheet)).toMatch(/weren't linked/);
    expect(await w.eventsOf([first!])).toEqual([[]]);
  });

  it("refuses an unknown, deleted or other group's event, or a note, naming eventIds, and adds nothing", async () => {
    const before = await w.count();
    for (const bad of [crypto.randomUUID(), w.gone.id, w.elsewhere.id, w.triage.id]) {
      const res = await w.call("log_symptom", { name: "Dizzy spell", eventIds: [w.er.id, bad] });
      expect(res.isError, bad).toBe(true);
      expect(res.structuredContent.error).toMatchObject({ issues: [{ path: "eventIds" }] });
    }
    expect(await w.count()).toBe(before);
  });

  it("links nothing for a member who can't write", async () => {
    const before = await w.count();
    const res = await assistantActionService.run(
      w.viewer.ctx,
      w.group.id,
      [{ type: "logSymptom", name: "Dizzy spell", occurredAt: at(day(-1), "09:00") }],
      { via: "Test Claude", eventIds: [w.er.id] },
    );
    expect(isError(res)).toBe(true);
    expect(await w.count()).toBe(before);
  });

  it("list_timeline with eventId gives an old event's entries, paged, with their events; never another group's", async () => {
    const [vital] = idsIn(
      await w.call("log_vitals", {
        readings: [{ type: "temperature", value: 38.1 }],
        occurredAt: at(day(-120), "18:00"),
        eventIds: [w.er.id],
      }),
    );
    const linked = ok(
      await timelineEntryService.list(w.owner.ctx, { groupId: w.group.id, linkedTo: w.er.id, limit: 100 }),
    ).data;
    expect(linked.map((e) => e.id)).toContain(vital);

    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await w.call("list_timeline", { eventId: w.er.id, limit: 2, ...(cursor && { cursor }) });
      const { entries, nextCursor } = page.structuredContent as {
        entries: { id: string; eventIds: string[] }[];
        nextCursor: string | null;
      };
      for (const entry of entries) expect(entry.eventIds).toContain(w.er.id);
      if (entries.some((e) => e.id === vital)) expect(textOf(page)).toContain(`(event id ${w.er.id})`);
      seen.push(...entries.map((e) => e.id));
      cursor = nextCursor ?? undefined;
    } while (cursor);
    expect(seen.sort()).toEqual(linked.map((e) => e.id).sort());
    expect(seen.length).toBeGreaterThan(2);

    const other = await w.call("list_timeline", { eventId: w.elsewhere.id });
    expect((other.structuredContent as { entries: unknown[] }).entries).toEqual([]);
  });
});

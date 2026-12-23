import {
  appointmentSeriesService,
  careGroupService,
  entryMemberService,
  providerService,
  seriesEditService,
  timelineEntryService,
} from "@caretook/data";
import { addDays, dayInZone, seriesVisitId } from "@caretook/data/domain";
import { ruleUntil } from "@caretook/data/series";
import { describe, expect, it } from "vitest";
import { createGroup, createUser, ok } from "../../../data/test/fixtures";
import { appUrls } from "../../../../apps/web/app/lib/app-shell/appUrls";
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

// cancel_event through /mcp with tokens from the real OAuth dance: a one-off
// cancelled with a reason reads back through upcoming, one visit of a
// server-built series is cancelled and detached while the next is unchanged,
// "this and later" ends a series (from a middle visit or its first), a
// started visit's "later" and a viewer's are refused, and a note, another
// group's event, a cancelled event and a read grant are refused with nothing
// written. All data is fictional.

const handler = mcpHandler();
const byId = (id: string) => ({ id: { type: "eq" as const, value: id } });
const ZONE = "America/Los_Angeles";
const DAY_MS = 86_400_000;
// The tool reads the real clock (`ctx.now`), so these days are from it.
// eslint-disable-next-line caretook/no-wall-clock -- the connector's own clock is real
const daysAhead = (days: number) => new Date(Date.now() + days * DAY_MS);

const world = async () => {
  const owner = await createUser("owner");
  const caretaker = await createUser("caretaker");
  const viewer = await createUser("viewer");
  // Only the caretaker connects: one password hash per test, not two.
  await enablePasswordSignIn(caretaker.user.id);
  const { group } = await createGroup(owner, [
    { user: caretaker.user, role: "caretaker" },
    { user: viewer.user, role: "viewer" },
  ]);
  const { group: other } = await createGroup(caretaker);
  ok(await careGroupService.update(owner.ctx, { filter: byId(group.id), data: { connectorsEnabled: true } }));
  const entry = async (groupId: string, kind: "event" | "note", title: string, days: number) =>
    ok(
      await timelineEntryService.create(caretaker.ctx, {
        groupId,
        ...(kind === "note" ? { kind: "note" as const } : { kind: "event" as const }),
        title,
        occurredAt: daysAhead(days).toISOString(),
        timeZone: ZONE,
      }),
    )!;
  const connect = async (scope: "read" | "readWrite" = "readWrite") =>
    (await connectAssistant({ email: caretaker.user.email, groupId: group.id, scope })).tokens.access_token;
  const row = async (id: string) =>
    ok(await timelineEntryService.getById(owner.ctx, id, { includeDeleted: true }))!;
  // A daily 10:00 series of `count` visits from `startsOn` (a day in ZONE); the
  // server writes its visits from today. Bounded, not the open 90 days: each
  // visit is a write, and "this and later" removes the rest one by one, which
  // ran near the 5 s timeout under a loaded check (B-1913).
  const series = async (startsOn: string, count: number) =>
    ok(
      await appointmentSeriesService.create(caretaker.ctx, {
        groupId: group.id,
        kind: "event",
        rule: `FREQ=DAILY;INTERVAL=1;COUNT=${count}`,
        startsOn,
        startTime: "10:00",
        timeZone: ZONE,
        title: "Physio",
        durationMinutes: 60,
      }),
    );
  const seriesRow = async (id: string) =>
    ok(await appointmentSeriesService.getById(owner.ctx, id, { includeDeleted: true }))!;
  return { owner, caretaker, viewer, group, other, entry, connect, row, series, seriesRow };
};

describe("cancel_event", () => {
  it("cancels a one-off event with a reason, and upcoming reads it back", async () => {
    const w = await world();
    const token = await w.connect();
    const event = await w.entry(w.group.id, "event", "Dr. Example check-up", 3);

    const res = await callTool(handler, token, "cancel_event", {
      eventId: event.id,
      reason: "  Doctor out sick  ",
    });
    expect(res.isError).toBeFalsy();
    expect(res.structuredContent).toMatchObject({
      eventId: event.id,
      title: "Dr. Example check-up",
      cancelled: true,
      reason: "Doctor out sick",
    });
    expect(textOf(res)).toContain(`${TEST_ORIGIN}${appUrls.entry(w.group.id, event.id)}`);
    expect(textOf(res)).toContain("Undo");

    const stored = await w.row(event.id);
    expect(stored).toMatchObject({
      cancelReason: "Doctor out sick",
      cancelledBy: w.caretaker.user.id,
      seriesDetached: false,
    });
    expect(stored.cancelledAt).toBeTruthy();

    const upcoming = await callTool(handler, token, "upcoming");
    const item = (upcoming.structuredContent.items as { id: string; cancelled: unknown }[]).find(
      (i) => i.id === event.id,
    );
    expect(item?.cancelled).toMatchObject({ reason: "Doctor out sick" });

    // A second cancel changes nothing.
    const again = await callTool(handler, token, "cancel_event", { eventId: event.id, reason: "Again" });
    expect(again).toMatchObject({ isError: true });
    expect(textOf(again)).toMatch(/already cancelled/i);
    expect((await w.row(event.id)).cancelReason).toBe("Doctor out sick");
  });

  it("cancels one visit of a series, detached, and leaves the next visit alone", async () => {
    const w = await world();
    const token = await w.connect();
    const series = ok(
      await appointmentSeriesService.create(w.caretaker.ctx, {
        groupId: w.group.id,
        kind: "event",
        rule: "FREQ=DAILY;INTERVAL=1;COUNT=4",
        startsOn: daysAhead(1).toISOString().slice(0, 10),
        startTime: "10:00",
        timeZone: ZONE,
        title: "Physio",
        durationMinutes: 60,
      }),
    );
    const listed = ok(
      await timelineEntryService.list(w.owner.ctx, { groupId: w.group.id, kinds: ["event"] }),
    );
    const visits = listed.data
      .filter((e) => e.seriesId === series.id)
      .sort((a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime());
    expect(visits.length).toBeGreaterThan(2);
    const [first, next] = visits;

    const res = await callTool(handler, token, "cancel_event", { eventId: first!.id });
    expect(res.isError).toBeFalsy();
    expect(res.structuredContent).toMatchObject({ detachedFromSeries: true, reason: null });

    expect(await w.row(first!.id)).toMatchObject({
      seriesId: series.id,
      seriesDetached: true,
      cancelReason: null,
      cancelledBy: w.caretaker.user.id,
    });
    expect((await w.row(first!.id)).cancelledAt).toBeTruthy();
    expect(await w.row(next!.id)).toMatchObject({
      seriesDetached: false,
      cancelledAt: null,
      cancelReason: null,
    });
    expect(ok(await appointmentSeriesService.getById(w.owner.ctx, series.id))).toMatchObject({
      rule: series.rule,
      startsOn: series.startsOn,
    });
  });

  it("cancels this and later visits: the series ends before it, touched visits kept, the rest removed", async () => {
    const w = await world();
    const token = await w.connect();
    const today = dayInZone(daysAhead(0), ZONE);
    // Twelve visits from three days back: today through today + 8 are written.
    const series = await w.series(addDays(today, -3), 12);
    const lastDay = addDays(today, 8);
    const visit = (offset: number) => seriesVisitId(series.id, addDays(today, offset));
    // A past visit (the server writes none before today), two days back.
    const past = ok(
      await timelineEntryService.create(w.caretaker.ctx, {
        groupId: w.group.id,
        kind: "event",
        title: "Physio",
        occurredAt: daysAhead(-2).toISOString(),
        timeZone: ZONE,
        seriesId: series.id,
        seriesDay: addDays(today, -2),
      }),
    )!;
    // A later visit with a note on it.
    const noted = await callTool(handler, token, "append_to_entry", {
      entryId: visit(5),
      lines: [{ text: "Bring the exercise sheet" }],
    });
    expect(noted.isError).toBeFalsy();
    // And one where a saved person, with no account, is the only one on it.
    const dee = ok(
      await providerService.create(w.caretaker.ctx, {
        groupId: w.group.id,
        name: "Dee Marsh",
        type: "neighbor",
      }),
    )!;
    ok(
      await entryMemberService.link(w.caretaker.ctx, {
        groupId: w.group.id,
        entryId: visit(6),
        role: "driver",
        contactId: dee.id,
      }),
    );

    // "Later" from a visit that has started: refused, nothing written.
    const refused = await callTool(handler, token, "cancel_event", { eventId: past.id, scope: "later" });
    expect(refused).toMatchObject({
      isError: true,
      structuredContent: { error: { code: "seriesEditService:pastVisit" } },
    });
    expect((await w.seriesRow(series.id)).rule).toBe(series.rule);
    expect((await w.row(past.id)).cancelledAt).toBeNull();

    const res = await callTool(handler, token, "cancel_event", {
      eventId: visit(3),
      scope: "later",
      reason: "Moving clinics",
    });
    expect(res.isError).toBeFalsy();
    const later: string[] = [];
    for (let day = addDays(today, 4); day <= lastDay; day = addDays(day, 1)) later.push(day);
    expect(res.structuredContent).toMatchObject({
      scope: "later",
      visitsCancelled: 3,
      visitsRemoved: later.length - 2,
      seriesDeleted: false,
    });
    expect(textOf(res)).toContain(`${TEST_ORIGIN}${appUrls.entry(w.group.id, visit(3))}`);

    expect(await w.seriesRow(series.id)).toMatchObject({
      rule: ruleUntil(series.rule, addDays(today, 2)),
      deletedAt: null,
    });
    for (const id of [visit(3), visit(5), visit(6)]) {
      const kept = await w.row(id);
      expect(kept).toMatchObject({
        seriesId: series.id,
        seriesDetached: true,
        cancelReason: "Moving clinics",
        cancelledBy: w.caretaker.user.id,
        deletedAt: null,
      });
      expect(kept.cancelledAt).toBeTruthy();
    }
    for (const day of later.filter((d) => d !== addDays(today, 5) && d !== addDays(today, 6)))
      expect((await w.row(seriesVisitId(series.id, day))).deletedAt).toBeTruthy();
    // Earlier and past visits are as they were.
    for (const id of [past.id, visit(0), visit(1), visit(2)])
      expect(await w.row(id)).toMatchObject({
        cancelledAt: null,
        seriesDetached: false,
        deletedAt: null,
      });
  });

  it("cancels a whole series from its first visit, and refuses a viewer's", async () => {
    const w = await world();
    const token = await w.connect();
    const today = dayInZone(daysAhead(0), ZONE);
    const series = await w.series(addDays(today, 1), 3);
    const first = seriesVisitId(series.id, addDays(today, 1));

    // A viewer is refused by the service, with nothing written.
    const viewers = await seriesEditService.applySeriesEdit(w.viewer.ctx, {
      visitId: first,
      scope: "later",
      change: { action: "cancel" },
    });
    expect(viewers).toMatchObject({ code: "permissions:unauthorized" });
    expect(await w.seriesRow(series.id)).toMatchObject({ rule: series.rule, deletedAt: null });
    expect((await w.row(first)).cancelledAt).toBeNull();

    const res = await callTool(handler, token, "cancel_event", { eventId: first, scope: "later" });
    expect(res.isError).toBeFalsy();
    expect(res.structuredContent).toMatchObject({ visitsCancelled: 1, seriesDeleted: true });
    expect((await w.seriesRow(series.id)).deletedAt).toBeTruthy();
    expect(await w.row(first)).toMatchObject({ seriesDetached: true, deletedAt: null });
    expect((await w.row(first)).cancelledAt).toBeTruthy();
    expect((await w.row(seriesVisitId(series.id, addDays(today, 2)))).deletedAt).toBeTruthy();
  });

  it("refuses a note, another group's event and an unknown id, writing nothing", async () => {
    const w = await world();
    const token = await w.connect();
    const note = await w.entry(w.group.id, "note", "A note", -1);
    // The caretaker's second group isn't this connection's.
    const elsewhere = await w.entry(w.other.id, "event", "Elsewhere visit", 2);

    expect(await callTool(handler, token, "cancel_event", { eventId: note.id })).toMatchObject({
      isError: true,
      structuredContent: {
        error: { code: "connectorTool:onlyEvents", message: "Only events can be cancelled" },
      },
    });
    expect(await callTool(handler, token, "cancel_event", { eventId: elsewhere.id })).toMatchObject({
      isError: true,
      structuredContent: { error: { code: "assistantActionService:entryNotFound" } },
    });
    expect(
      await callTool(handler, token, "cancel_event", { eventId: "00000000-0000-4000-8000-000000000000" }),
    ).toMatchObject({ isError: true });
    // A one-off has no later visits.
    const oneOff = await w.entry(w.group.id, "event", "Dr. Example check-up", 3);
    const later = await callTool(handler, token, "cancel_event", { eventId: oneOff.id, scope: "later" });
    expect(later).toMatchObject({
      isError: true,
      structuredContent: { error: { code: "connectorTool:invalid", issues: [{ path: "scope" }] } },
    });
    expect((await w.row(oneOff.id)).cancelledAt).toBeNull();

    expect((await w.row(note.id)).cancelledAt).toBeNull();
    expect(ok(await timelineEntryService.getById(w.caretaker.ctx, elsewhere.id))!.cancelledAt).toBeNull();
  });

  it("isn't for a read grant", async () => {
    const w = await world();
    const reader = await w.connect("read");
    const event = await w.entry(w.group.id, "event", "Dr. Example check-up", 3);
    const refused = await mcpPost(handler, reader, toolRequest("cancel_event", { eventId: event.id }));
    expect(refused.status).toBe(403);
    expect((await w.row(event.id)).cancelledAt).toBeNull();
  });
});

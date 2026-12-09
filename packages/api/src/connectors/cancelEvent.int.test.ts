import { appointmentSeriesService, careGroupService, timelineEntryService } from "@caretook/data";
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
// and a note, another group's event, a cancelled event and a read grant are
// refused with nothing written. All data is fictional.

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
  for (const who of [owner, caretaker]) await enablePasswordSignIn(who.user.id);
  const { group } = await createGroup(owner, [{ user: caretaker.user, role: "caretaker" }]);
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
  const row = async (id: string) => ok(await timelineEntryService.getById(owner.ctx, id))!;
  return { owner, caretaker, group, other, entry, connect, row };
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
        rule: "FREQ=DAILY;INTERVAL=1",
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

  it("refuses a note, another group's event and an unknown id, writing nothing", async () => {
    const w = await world();
    const token = await w.connect();
    const note = await w.entry(w.group.id, "note", "A note", -1);
    // The caretaker's second group isn't this connection's.
    const elsewhere = await w.entry(w.other.id, "event", "Elsewhere visit", 2);

    expect(await callTool(handler, token, "cancel_event", { eventId: note.id })).toMatchObject({
      isError: true,
      structuredContent: { error: { code: "assistantActionService:notEditable" } },
    });
    expect(await callTool(handler, token, "cancel_event", { eventId: elsewhere.id })).toMatchObject({
      isError: true,
      structuredContent: { error: { code: "assistantActionService:entryNotFound" } },
    });
    expect(
      await callTool(handler, token, "cancel_event", { eventId: "00000000-0000-4000-8000-000000000000" }),
    ).toMatchObject({ isError: true });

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

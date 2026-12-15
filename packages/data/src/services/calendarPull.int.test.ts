import type { Tx } from "../db";
import type { GoogleCalendarConnection } from "../db/schema";
import type { AppError } from "../errors";
import type { FakeGoogleCalendar, GoogleCalendarClient, GoogleEvent } from "../google";

import { and, eq, notInArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createWorld, ok, system } from "../../test/fixtures";
import { withRerunPlan } from "../../test/rerunPlan";
import { getDb, withTransaction } from "../db";
import {
  calendarSyncJobSchema,
  googleCalendarConnectionSchema,
  googleEventLinkSchema,
  noteDocumentSchema,
  todoSchema,
  timelineEntrySchema,
  userSchema,
} from "../db/schema";
import { isError, newError } from "../errors";
import {
  fakeGoogleCalendar,
  googleEventId,
  setCalendarBackgroundRunner,
  setGoogleCalendarClient,
  UID_PROPERTY,
} from "../google";
import { careGroupMemberModel, timelineEntryModel } from "../models";
import { openGoogleToken } from "../utils/googleToken";
import * as appointmentSeriesService from "./appointmentSeriesService";
import * as calendarPullService from "./calendarPullService";
import * as calendarSyncService from "./calendarSyncService";
import * as careGroupMemberService from "./careGroupMemberService";
import * as googleConnectionService from "./googleConnectionService";
import { lockMember } from "./googleRun";
import * as noteDocumentService from "./noteDocumentService";
import * as todoService from "./todoService";
import * as timelineEntryService from "./timelineEntryService";

// The real service, whose document create a test can make fail once.
vi.mock(import("./noteDocumentService"), async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, create: vi.fn(real.create) };
});

// Google Calendar pull, against the in-memory fake
// playing the member in Google: moves, deletes and new events come back and
// are written as that member; what their role can't do is put back by the
// next push. Pushes run as in production (after the commit, captured here
// and awaited). Names, places and tokens are made up.

let google: FakeGoogleCalendar;
let pending: Promise<unknown>[] = [];
/** Wait for every push started after a commit. */
const settled = async () => {
  while (pending.length) {
    const batch = pending;
    pending = [];
    await Promise.all(batch);
  }
};

beforeAll(() => {
  setCalendarBackgroundRunner((work) => pending.push(work));
});
afterAll(() => {
  setCalendarBackgroundRunner(null);
  setGoogleCalendarClient(undefined);
});
beforeEach(() => {
  google = fakeGoogleCalendar();
  setGoogleCalendarClient(google);
  pending = [];
});

const DAY = 86_400_000;
const HOUR = 3_600_000;
const LA = "America/Los_Angeles";
const inDays = (days: number, hour = 17) => {
  const at = new Date(Date.now() + days * DAY);
  at.setUTCHours(hour, 0, 0, 0);
  return at.toISOString();
};
const plusHours = (iso: string, hours: number) =>
  new Date(new Date(iso).getTime() + hours * HOUR).toISOString();
const timed = (iso: string) => ({ dateTime: iso, timeZone: LA });

const setup = async () => {
  const {
    u: { owner, caretaker, viewer },
    group,
  } = await createWorld({ members: ["caretaker", "viewer"] });
  const appointment = ok(
    await timelineEntryService.create(owner.ctx, {
      groupId: group.id,
      kind: "event",
      title: "Dialysis",
      place: "Riverside Clinic",
      occurredAt: inDays(1),
      endsAt: inDays(1, 18),
      timeZone: LA,
      details: null,
    }),
  )!;
  const todo = ok(
    await todoService.create(owner.ctx, {
      groupId: group.id,
      title: "Pick up the walker",
      dueOn: inDays(3).slice(0, 10),
    }),
  )!;
  return { owner, caretaker, viewer, group, appointment, todo };
};

type Member = { ctx: { authUser: { id: string } } };

/** Connect `who` (start, consent at the fake, complete) and let the first push finish. A reconnect names its `account`. */
const connect = async (who: Member, groupId: string, account?: string) => {
  const started = ok(await googleConnectionService.start(who.ctx as never, groupId));
  const state = new URL(started.url).searchParams.get("state")!;
  const code = google.grant({ account });
  const done = ok(await googleConnectionService.complete(who.ctx as never, { code, state }));
  await settled();
  return connectionRow(done.connectionId);
};

const connectionRow = async (id: string) => {
  const [row] = await getDb()
    .select()
    .from(googleCalendarConnectionSchema)
    .where(eq(googleCalendarConnectionSchema.id, id));
  return row!;
};

/** Pull the connection now (as the cron would when it's due), then let the pushes it caused finish. */
const pull = async (conn: GoogleCalendarConnection, now = new Date()) => {
  const result = await calendarPullService.pullConnection(await connectionRow(conn.id), {
    client: google,
    now,
  });
  await settled();
  // An overwrite queues the connection's push; run it as the cron would.
  ok(await calendarSyncService.runDue({ client: google, now }));
  if (isError(result)) throw new Error(`pull failed: ${String(result.code)}`);
  return result;
};

/** Google's copy of an item. */
const eventOf = (conn: GoogleCalendarConnection, uid: string): GoogleEvent =>
  google.event(conn.calendarId, googleEventId(uid))!;

const entryRow = async (id: string) => {
  const [row] = await getDb().select().from(timelineEntrySchema).where(eq(timelineEntrySchema.id, id));
  return row!;
};

const ms = (value: string | null | undefined) => (value ? new Date(value).getTime() : null);

describe("pulling", () => {
  it("applies nothing on the first pull after connecting: every event is our own push", async () => {
    const { caretaker, group } = await setup();
    const conn = await connect(caretaker, group.id);
    const result = await pull(conn);
    expect(result).toMatchObject({ status: "pulled", applied: 0, overwritten: 0, fullSync: true });
    expect(result.status === "pulled" && result.ignored).toBe(2);
    const after = await connectionRow(conn.id);
    expect(after.syncToken).not.toBeNull();
    expect(after.lastPulledAt).not.toBeNull();
  });

  it("brings a move back as the member, and its push afterwards is an echo", async () => {
    const { caretaker, group, appointment } = await setup();
    const conn = await connect(caretaker, group.id);
    await pull(conn);

    const uid = `entry:${appointment.id}`;
    const start = plusHours(appointment.occurredAt, 2);
    const end = plusHours(appointment.occurredAt, 3.5);
    google.user.move(conn.calendarId, googleEventId(uid), timed(start), timed(end));
    expect(await pull(conn)).toMatchObject({ applied: 1, overwritten: 0 });

    const row = await entryRow(appointment.id);
    expect(ms(row.occurredAt)).toBe(ms(start));
    expect(ms(row.endsAt)).toBe(ms(end));
    // Written as the caretaker who moved it in Google.
    expect(row.updatedBy).toBe(caretaker.user.id);
    // Our push afterwards comes back as an echo.
    expect(await pull(conn)).toMatchObject({ applied: 0, overwritten: 0 });
    expect(ms((eventOf(conn, uid).start as { dateTime: string }).dateTime)).toBe(ms(start));
  });

  it("cancels an appointment deleted in Google, which stays in Google marked cancelled", async () => {
    const { caretaker, group, appointment } = await setup();
    const conn = await connect(caretaker, group.id);
    await pull(conn);
    const uid = `entry:${appointment.id}`;
    google.user.delete(conn.calendarId, googleEventId(uid));
    expect(await pull(conn)).toMatchObject({ applied: 1 });

    const row = await entryRow(appointment.id);
    expect(row.cancelledAt).not.toBeNull();
    expect(row.cancelledBy).toBe(caretaker.user.id);
    expect(row.cancelReason).toBe(calendarPullService.DELETED_IN_GOOGLE_REASON);
    expect(row.deletedAt).toBeNull();
    const event = eventOf(conn, uid);
    expect(event.status).toBe("confirmed");
    expect(event.summary).toMatch(/^Cancelled: /);
  });

  it("moves the due day of a todo moved in Google", async () => {
    const { caretaker, group, todo } = await setup();
    const conn = await connect(caretaker, group.id);
    await pull(conn);
    const uid = `todo:${todo.id}`;
    const day = inDays(5).slice(0, 10);
    google.user.move(conn.calendarId, googleEventId(uid), { date: day }, { date: inDays(6).slice(0, 10) });
    await pull(conn);
    expect(ok(await todoService.getById(caretaker.ctx as never, todo.id))).toMatchObject({
      dueOn: day,
      dueTime: null,
    });
  });

  it("leaves a past event as it was when its Google event is deleted, and it stays deleted", async () => {
    const { owner, caretaker, group } = await setup();
    const past = ok(
      await timelineEntryService.create(owner.ctx, {
        groupId: group.id,
        kind: "event",
        title: "Cardiology follow-up",
        occurredAt: inDays(-3),
        endsAt: inDays(-3, 18),
        timeZone: LA,
        details: null,
      }),
    )!;
    const conn = await connect(caretaker, group.id);
    await pull(conn);
    const uid = `entry:${past.id}`;
    google.user.delete(conn.calendarId, googleEventId(uid));
    expect(await pull(conn)).toMatchObject({ applied: 0, overwritten: 0, ignored: 1 });

    const row = await entryRow(past.id);
    expect(row).toMatchObject({ cancelledAt: null, cancelReason: null, deletedAt: null });

    // The daily push doesn't bring it back: nothing about the item changed.
    ok(await calendarSyncService.enqueue(undefined, { connectionId: conn.id }, "daily"));
    ok(await calendarSyncService.runDue({ client: google }));
    await settled();
    expect(eventOf(conn, uid).status).toBe("cancelled");

    // Its time corrected in Caretook afterwards (the member's generic event shows no place), it is written again.
    const corrected = plusHours(past.occurredAt, 1);
    ok(
      await timelineEntryService.update(owner.ctx, past.id, {
        occurredAt: corrected,
        endsAt: plusHours(corrected, 1),
      }),
    );
    await settled();
    ok(await calendarSyncService.runDue({ client: google }));
    await settled();
    expect(eventOf(conn, uid).status).toBe("confirmed");
  });

  it("keeps an upcoming todo open when its Google event is deleted, and writes the event back", async () => {
    const { caretaker, group, todo } = await setup();
    const conn = await connect(caretaker, group.id);
    await pull(conn);
    const uid = `todo:${todo.id}`;
    google.user.delete(conn.calendarId, googleEventId(uid));
    expect(await pull(conn)).toMatchObject({ applied: 0, overwritten: 1 });

    const [row] = await getDb().select().from(todoSchema).where(eq(todoSchema.id, todo.id));
    expect(row).toMatchObject({ doneAt: null, doneBy: null, deletedAt: null });
    expect(eventOf(conn, uid).status).toBe("confirmed");
    // The event written back comes in as our own echo.
    expect(await pull(conn)).toMatchObject({ applied: 0, overwritten: 0 });
  });

  it("gives a stored future note no item: nothing is pushed for it, and its plan is ignored", async () => {
    const { caretaker, group, appointment } = await setup();
    const note = ok(
      await timelineEntryModel.create({
        ...system,
        data: {
          groupId: group.id,
          recipientId: (await entryRow(appointment.id)).recipientId,
          kind: "note",
          title: "Call the pharmacy",
          occurredAt: inDays(2),
          timeZone: LA,
        },
      }),
    )!;
    const conn = await connect(caretaker, group.id);
    await pull(conn);
    const uid = `entry:${note.id}`;
    expect(
      (await calendarSyncService.groupItems(group.id, new Date())) as { uid: string }[],
    ).not.toContainEqual(expect.objectContaining({ uid }));
    expect(google.event(conn.calendarId, googleEventId(uid))).toBeNull();
    expect(google.event(conn.calendarId, googleEventId(`entry:${appointment.id}`))).not.toBeNull();
  });

  it("takes a new event made in Google in as an appointment, then tags it, generic", async () => {
    const { caretaker, group } = await setup();
    const conn = await connect(caretaker, group.id);
    await pull(conn);
    const start = inDays(4, 20);
    const made = google.user.create(conn.calendarId, {
      summary: "Eye exam",
      start: timed(start),
      end: timed(plusHours(start, 1)),
    });
    expect(await pull(conn)).toMatchObject({ applied: 1 });

    const [linked] = await getDb()
      .select()
      .from(googleEventLinkSchema)
      .where(
        and(
          eq(googleEventLinkSchema.connectionId, conn.id),
          eq(googleEventLinkSchema.googleEventId, made.id),
        ),
      );
    const entryId = linked!.itemUid.replace(/^entry:/, "");
    const row = await entryRow(entryId);
    expect(row).toMatchObject({ kind: "event", title: "Eye exam", groupId: group.id, timeZone: LA });
    expect(ms(row.occurredAt)).toBe(ms(start));
    expect(row.createdBy).toBe(caretaker.user.id);
    // An empty live-notes document, as an appointment made in Caretook has.
    const docs = await getDb().select().from(noteDocumentSchema).where(eq(noteDocumentSchema.id, entryId));
    expect(docs).toHaveLength(1);

    // The push tagged Google's event (its id kept) with our uid, in generic words.
    const tagged = google.event(conn.calendarId, made.id)!;
    expect(tagged.privateProperties[UID_PROPERTY]).toBe(`entry:${entryId}`);
    expect(tagged.summary).toBe("Event for Edith Example");
    expect(google.events(conn.calendarId)).toHaveLength(3);
    // And it isn't taken in twice.
    expect(await pull(conn)).toMatchObject({ applied: 0 });
    expect(google.events(conn.calendarId)).toHaveLength(3);
  });

  it("moves a series visit on its own (detached)", async () => {
    const { owner, group } = await setup();
    const startsOn = inDays(2).slice(0, 10);
    const series = ok(
      await appointmentSeriesService.create(owner.ctx, {
        groupId: group.id,
        kind: "event",
        rule: "FREQ=DAILY;INTERVAL=1;COUNT=3",
        startsOn,
        startTime: "09:00",
        timeZone: LA,
        title: "Physical therapy",
        durationMinutes: 60,
        toppedUpThrough: null,
      }),
    );
    const conn = await connect(owner, group.id);
    await pull(conn);
    const visits = await getDb()
      .select()
      .from(timelineEntrySchema)
      .where(eq(timelineEntrySchema.seriesId, series.id))
      .orderBy(timelineEntrySchema.occurredAt);
    expect(visits).toHaveLength(3);
    const visit = visits[1]!;
    const start = plusHours(visit.occurredAt, 3);
    google.user.move(
      conn.calendarId,
      googleEventId(`entry:${visit.id}`),
      timed(start),
      timed(plusHours(start, 1)),
    );
    expect(await pull(conn)).toMatchObject({ applied: 1 });
    const row = await entryRow(visit.id);
    expect(row).toMatchObject({ seriesId: series.id, seriesDetached: true });
    expect(ms(row.occurredAt)).toBe(ms(start));
    // The other visits are as they were.
    expect((await entryRow(visits[2]!.id)).seriesDetached).toBe(false);
  });
});

describe("the Google horizon", () => {
  const linkOf = async (conn: GoogleCalendarConnection, googleEventId: string) => {
    const [row] = await getDb()
      .select()
      .from(googleEventLinkSchema)
      .where(
        and(
          eq(googleEventLinkSchema.connectionId, conn.id),
          eq(googleEventLinkSchema.googleEventId, googleEventId),
        ),
      );
    return row;
  };

  it("takes an event made in Google 200 days out, a later move of it, and keeps it at the next push", async () => {
    const { caretaker, group } = await setup();
    const conn = await connect(caretaker, group.id);
    await pull(conn);
    const start = inDays(200, 20);
    const made = google.user.create(conn.calendarId, {
      summary: "Knee surgery consult",
      start: timed(start),
      end: timed(plusHours(start, 1)),
    });
    expect(await pull(conn)).toMatchObject({ applied: 1 });
    const linked = await linkOf(conn, made.id);
    const entryId = linked!.itemUid.replace(/^entry:/, "");
    expect(await entryRow(entryId)).toMatchObject({ kind: "event", title: "Knee surgery consult" });

    const movedTo = inDays(210, 20);
    google.user.move(conn.calendarId, made.id, timed(movedTo), timed(plusHours(movedTo, 1)));
    expect(await pull(conn)).toMatchObject({ applied: 1 });
    expect(ms((await entryRow(entryId)).occurredAt)).toBe(ms(movedTo));

    ok(await calendarSyncService.enqueue(undefined, { connectionId: conn.id }, "daily"));
    ok(await calendarSyncService.runDue({ client: google }));
    await settled();
    expect(google.event(conn.calendarId, made.id)!.status).toBe("confirmed");
    expect(await linkOf(conn, made.id)).toBeDefined();
  });

  it("leaves an instance of a Google repeat 200 days out for later", async () => {
    const { caretaker, group } = await setup();
    const conn = await connect(caretaker, group.id);
    await pull(conn);
    const start = inDays(200, 20);
    const instance = google.user.create(conn.calendarId, {
      summary: "Weekly infusion",
      start: timed(start),
      end: timed(plusHours(start, 1)),
      recurring: true,
    });
    expect(await pull(conn)).toMatchObject({ applied: 0, overwritten: 0, ignored: 1 });
    expect(await linkOf(conn, instance.id)).toBeUndefined();
  });
});

describe("the daily catch-up", () => {
  // Pushes started after a commit use the real clock, so each story starts in
  // the past and its catch-up runs at about the real now.
  const hoursAfter = (at: Date, hours: number) => new Date(at.getTime() + hours * HOUR);
  const makeAt = (conn: GoogleCalendarConnection, summary: string, iso: string, recurring = false) =>
    google.user.create(conn.calendarId, {
      summary,
      start: timed(iso),
      end: timed(plusHours(iso, 1)),
      recurring,
    });
  const linkOf = async (conn: GoogleCalendarConnection, eventId: string) => {
    const [row] = await getDb()
      .select()
      .from(googleEventLinkSchema)
      .where(
        and(
          eq(googleEventLinkSchema.connectionId, conn.id),
          eq(googleEventLinkSchema.googleEventId, eventId),
        ),
      );
    return row;
  };
  const entriesTitled = (groupId: string, title: string) =>
    getDb()
      .select()
      .from(timelineEntrySchema)
      .where(and(eq(timelineEntrySchema.groupId, groupId), eq(timelineEntrySchema.title, title)));
  const dueNow = (conn: GoogleCalendarConnection) =>
    getDb()
      .update(googleCalendarConnectionSchema)
      .set({ lastCatchUpAt: null })
      .where(eq(googleCalendarConnectionSchema.id, conn.id));

  it("takes an event once it comes inside the horizon, once, and lists at most daily", async () => {
    const { caretaker, group } = await setup();
    const conn = await connect(caretaker, group.id);
    const first = new Date(Date.now() - 40 * DAY);
    const made = makeAt(conn, "Far-off scan", new Date(first.getTime() + 400 * DAY).toISOString());

    expect(await pull(conn, first)).toMatchObject({ applied: 0 });
    expect(await linkOf(conn, made.id)).toBeUndefined();
    expect(ms((await connectionRow(conn.id)).lastCatchUpAt)).toBe(first.getTime());

    const later = new Date();
    expect(await pull(conn, later)).toMatchObject({ applied: 1 });
    const linked = await linkOf(conn, made.id);
    expect(linked?.itemUid).toMatch(/^entry:/);
    expect(await entriesTitled(group.id, "Far-off scan")).toHaveLength(1);

    const lists = google.calls.listWindow;
    expect(await pull(conn, hoursAfter(later, 1))).toMatchObject({ applied: 0 });
    expect(google.calls.listWindow).toBe(lists);

    expect(await pull(conn, hoursAfter(later, 25))).toMatchObject({ applied: 0 });
    expect(google.calls.listWindow).toBe(lists + 1);
    expect(await entriesTitled(group.id, "Far-off scan")).toHaveLength(1);
  });

  it("takes a weekly Google repeat only inside 90 days, and one more a week later", async () => {
    const { caretaker, group } = await setup();
    const conn = await connect(caretaker, group.id);
    const first = new Date(Date.now() - 7 * DAY);
    // Weekly from day 5: days 82 and 89 are inside 90, day 96 is inside only after a week.
    const days = Array.from({ length: 14 }, (_, week) => 5 + week * 7);
    for (const day of days)
      makeAt(conn, "Weekly infusion", new Date(first.getTime() + day * DAY).toISOString(), true);

    await pull(conn, first);
    expect(await entriesTitled(group.id, "Weekly infusion")).toHaveLength(days.filter((d) => d < 90).length);
    await pull(conn, new Date());
    expect(await entriesTitled(group.id, "Weekly infusion")).toHaveLength(days.filter((d) => d < 97).length);
  });

  it("leaves a linked event's item and the sync token alone", async () => {
    const { caretaker, group, appointment } = await setup();
    const conn = await connect(caretaker, group.id);
    await pull(conn);
    const start = plusHours(appointment.occurredAt, 2);
    google.user.move(
      conn.calendarId,
      googleEventId(`entry:${appointment.id}`),
      timed(start),
      timed(plusHours(start, 1)),
    );
    // The change list has already passed this move, so only the catch-up could see it.
    const session = ok(
      await google.refresh(openGoogleToken((await connectionRow(conn.id)).refreshTokenSealed!, conn.id)!),
    );
    const current = ok(await session.listChanges(conn.calendarId, null));
    if (current.fullSyncRequired) throw new Error("expected a token");
    await getDb()
      .update(googleCalendarConnectionSchema)
      .set({ syncToken: current.syncToken, lastCatchUpAt: null })
      .where(eq(googleCalendarConnectionSchema.id, conn.id));

    const lists = google.calls.listWindow;
    expect(await pull(conn)).toMatchObject({ applied: 0, overwritten: 0 });
    expect(google.calls.listWindow).toBe(lists + 1);
    expect(ms((await entryRow(appointment.id)).occurredAt)).toBe(ms(appointment.occurredAt));
    expect((await connectionRow(conn.id)).syncToken).toBe(current.syncToken);
  });

  it("overwrites a viewer's unlinked event, as a pull does", async () => {
    const { viewer, group } = await setup();
    const conn = await connect(viewer, group.id);
    const first = new Date(Date.now() - 40 * DAY);
    const made = makeAt(conn, "Viewer's far event", new Date(first.getTime() + 400 * DAY).toISOString());
    expect(await pull(conn, first)).toMatchObject({ overwritten: 0 });

    expect(await pull(conn, new Date())).toMatchObject({ applied: 0, overwritten: 1 });
    expect(google.event(conn.calendarId, made.id)!.status).toBe("cancelled");
    expect(await entriesTitled(group.id, "Viewer's far event")).toHaveLength(0);
  });

  it("keeps the pull's changes and token when the window list fails, and runs again next pull", async () => {
    const { caretaker, group, appointment } = await setup();
    const conn = await connect(caretaker, group.id);
    await pull(conn);
    await dueNow(conn);
    const start = plusHours(appointment.occurredAt, 1);
    google.user.move(
      conn.calendarId,
      googleEventId(`entry:${appointment.id}`),
      timed(start),
      timed(plusHours(start, 1)),
    );
    const before = (await connectionRow(conn.id)).syncToken;
    google.failCalls(true, "listWindow");
    expect(await pull(conn)).toMatchObject({ status: "pulled", applied: 1 });
    google.failCalls(false, "listWindow");

    const after = await connectionRow(conn.id);
    expect(ms((await entryRow(appointment.id)).occurredAt)).toBe(ms(start));
    expect(after.syncToken).not.toBe(before);
    expect(after.lastCatchUpAt).toBeNull();

    const lists = google.calls.listWindow;
    await pull(conn);
    expect(google.calls.listWindow).toBe(lists + 1);
    expect((await connectionRow(conn.id)).lastCatchUpAt).not.toBeNull();
  });
});

describe("what the member can't do", () => {
  it("puts a viewer's move back on the next push, and removes their new event", async () => {
    const { viewer, group, appointment } = await setup();
    const conn = await connect(viewer, group.id);
    await pull(conn);
    const uid = `entry:${appointment.id}`;
    google.user.move(
      conn.calendarId,
      googleEventId(uid),
      timed(plusHours(appointment.occurredAt, 2)),
      timed(plusHours(appointment.occurredAt, 3)),
    );
    const made = google.user.create(conn.calendarId, {
      summary: "Dentist",
      start: timed(inDays(4)),
      end: timed(inDays(4, 18)),
    });
    expect(await pull(conn)).toMatchObject({ applied: 0, overwritten: 2 });

    // Caretook is unchanged, and Google has our version back.
    const row = await entryRow(appointment.id);
    expect(ms(row.occurredAt)).toBe(ms(appointment.occurredAt));
    expect(row.updatedBy).not.toBe(viewer.user.id);
    expect(ms((eventOf(conn, uid).start as { dateTime: string }).dateTime)).toBe(ms(appointment.occurredAt));
    expect(google.event(conn.calendarId, made.id)!.status).toBe("cancelled");
    expect(google.events(conn.calendarId)).toHaveLength(2);
    // The put-back events come back as echoes.
    expect(await pull(conn)).toMatchObject({ applied: 0, overwritten: 0 });
  });

  it("puts back a viewer's deleted todos, even one assigned to them, and completes neither", async () => {
    const { owner, viewer, group, todo } = await setup();
    const theirs = ok(
      await todoService.create(owner.ctx, {
        groupId: group.id,
        title: "Pick up groceries",
        dueOn: inDays(3).slice(0, 10),
        assigneeId: viewer.user.id,
      }),
    )!;
    const conn = await connect(viewer, group.id);
    await pull(conn);
    google.user.delete(conn.calendarId, googleEventId(`todo:${todo.id}`));
    google.user.delete(conn.calendarId, googleEventId(`todo:${theirs.id}`));
    expect(await pull(conn)).toMatchObject({ applied: 0, overwritten: 2 });

    const done = async (id: string) =>
      (await getDb().select().from(todoSchema).where(eq(todoSchema.id, id)))[0]!.doneBy;
    expect(await done(todo.id)).toBeNull();
    expect(await done(theirs.id)).toBeNull();
    expect(eventOf(conn, `todo:${todo.id}`).status).toBe("confirmed");
    expect(eventOf(conn, `todo:${theirs.id}`).status).toBe("confirmed");
  });
});

describe("an Easy helper", () => {
  const easySetup = async () => {
    const {
      u: { owner, caretaker, easy_helper: helper },
      group,
      membershipOf,
    } = await createWorld({ members: ["caretaker", "easy_helper"] });
    const event = async (who: typeof owner, title: string) =>
      ok(
        await timelineEntryService.create(who.ctx, {
          groupId: group.id,
          kind: "event",
          title,
          occurredAt: inDays(1),
          endsAt: inDays(1, 18),
          timeZone: LA,
          details: null,
        }),
      )!;
    return { owner, caretaker, helper, group, membershipOf, event };
  };
  const eyeExam = (conn: GoogleCalendarConnection, days = 4) =>
    google.user.create(conn.calendarId, {
      summary: "Eye exam",
      start: timed(inDays(days, 20)),
      end: timed(inDays(days, 21)),
    });
  const eyeExams = (groupId: string) =>
    getDb()
      .select()
      .from(timelineEntrySchema)
      .where(and(eq(timelineEntrySchema.groupId, groupId), eq(timelineEntrySchema.title, "Eye exam")));
  const documentsIn = (groupId: string) =>
    getDb().select().from(noteDocumentSchema).where(eq(noteDocumentSchema.groupId, groupId));
  const linksOfEvent = (conn: GoogleCalendarConnection, googleEventIdOf: string) =>
    getDb()
      .select()
      .from(googleEventLinkSchema)
      .where(
        and(
          eq(googleEventLinkSchema.connectionId, conn.id),
          eq(googleEventLinkSchema.googleEventId, googleEventIdOf),
        ),
      );
  const move = (conn: GoogleCalendarConnection, id: string, occurredAt: string, hours = 2) => {
    const start = plusHours(occurredAt, hours);
    google.user.move(conn.calendarId, googleEventId(`entry:${id}`), timed(start), timed(plusHours(start, 1)));
    return start;
  };
  const googleStart = (conn: GoogleCalendarConnection, uid: string) =>
    ms((eventOf(conn, uid).start as { dateTime: string }).dateTime);

  it("keeps their new Google event: theirs, with its document, tagged by the push, and movable", async () => {
    const { helper, group } = await easySetup();
    const conn = await connect(helper, group.id);
    await pull(conn);
    const made = eyeExam(conn);
    expect(await pull(conn)).toMatchObject({ applied: 1, overwritten: 0 });

    const [entry, ...more] = await eyeExams(group.id);
    expect(more).toEqual([]);
    expect(entry).toMatchObject({ kind: "event", createdBy: helper.user.id, timeZone: LA });
    expect(ms(entry!.occurredAt)).toBe(ms(inDays(4, 20)));
    expect(await documentsIn(group.id)).toMatchObject([{ id: entry!.id, createdBy: helper.user.id }]);
    const [linked] = await linksOfEvent(conn, made.id);
    expect(linked!.itemUid).toBe(`entry:${entry!.id}`);
    expect(linked!.pushedHash).not.toBe("");
    expect(google.event(conn.calendarId, made.id)).toMatchObject({
      status: "confirmed",
      summary: "Event for Edith Example",
      privateProperties: { [UID_PROPERTY]: `entry:${entry!.id}` },
    });
    // Our tag comes back as an echo, and it isn't taken in twice.
    expect(await pull(conn)).toMatchObject({ applied: 0, overwritten: 0 });

    const movedTo = inDays(5, 20);
    google.user.move(conn.calendarId, made.id, timed(movedTo), timed(inDays(5, 21)));
    expect(await pull(conn)).toMatchObject({ applied: 1, overwritten: 0 });
    expect(ms((await entryRow(entry!.id)).occurredAt)).toBe(ms(movedTo));
    expect(await eyeExams(group.id)).toHaveLength(1);
  });

  it("keeps their new event that only the daily catch-up sees", async () => {
    const { helper, group } = await easySetup();
    const conn = await connect(helper, group.id);
    const first = new Date(Date.now() - 40 * DAY);
    eyeExam(conn, 360);
    expect(await pull(conn, first)).toMatchObject({ applied: 0, overwritten: 0 });
    expect(await pull(conn)).toMatchObject({ applied: 1, overwritten: 0 });
    expect(await eyeExams(group.id)).toMatchObject([{ createdBy: helper.user.id }]);
  });

  it("applies a move of an event they created", async () => {
    const { helper, group, event } = await easySetup();
    const mine = await event(helper, "Walk in the park");
    const conn = await connect(helper, group.id);
    await pull(conn);
    const start = move(conn, mine.id, mine.occurredAt);
    expect(await pull(conn)).toMatchObject({ applied: 1, overwritten: 0 });
    const row = await entryRow(mine.id);
    expect(ms(row.occurredAt)).toBe(ms(start));
    expect(row.updatedBy).toBe(helper.user.id);
    expect(googleStart(conn, `entry:${mine.id}`)).toBe(ms(start));
  });

  it("puts back their move of someone else's event", async () => {
    const { owner, helper, group, event } = await easySetup();
    const theirs = await event(owner, "Dialysis");
    const conn = await connect(helper, group.id);
    await pull(conn);
    move(conn, theirs.id, theirs.occurredAt);
    expect(await pull(conn)).toMatchObject({ applied: 0, overwritten: 1 });
    const row = await entryRow(theirs.id);
    expect(ms(row.occurredAt)).toBe(ms(theirs.occurredAt));
    expect(row.updatedBy).toBe(owner.user.id);
    expect(googleStart(conn, `entry:${theirs.id}`)).toBe(ms(theirs.occurredAt));
  });

  it("puts back their delete of any event, their own too", async () => {
    const { owner, helper, group, event } = await easySetup();
    const entries = [await event(owner, "Dialysis"), await event(helper, "Walk in the park")];
    const conn = await connect(helper, group.id);
    await pull(conn);
    for (const { id } of entries) google.user.delete(conn.calendarId, googleEventId(`entry:${id}`));
    expect(await pull(conn)).toMatchObject({ applied: 0, overwritten: 2 });
    for (const { id } of entries) {
      expect(await entryRow(id)).toMatchObject({ cancelledAt: null, deletedAt: null });
      expect(eventOf(conn, `entry:${id}`).status).toBe("confirmed");
    }
  });

  it("puts back their move of a visit of a series they made as a caretaker", async () => {
    const { owner, caretaker, group, membershipOf } = await easySetup();
    const series = ok(
      await appointmentSeriesService.create(caretaker.ctx, {
        groupId: group.id,
        kind: "event",
        rule: "FREQ=DAILY;INTERVAL=1;COUNT=2",
        startsOn: inDays(2).slice(0, 10),
        startTime: "09:00",
        timeZone: LA,
        title: "Physical therapy",
        durationMinutes: 60,
        toppedUpThrough: null,
      }),
    );
    const { id: membershipId } = await membershipOf(caretaker);
    ok(await careGroupMemberService.updateRole(owner.ctx, { id: membershipId, role: "easy_helper" }));
    const conn = await connect(caretaker, group.id);
    await pull(conn);
    const [visit] = await getDb()
      .select()
      .from(timelineEntrySchema)
      .where(eq(timelineEntrySchema.seriesId, series.id));
    expect(visit!.createdBy).toBe(caretaker.user.id);
    move(conn, visit!.id, visit!.occurredAt);
    expect(await pull(conn)).toMatchObject({ applied: 0, overwritten: 1 });
    const row = await entryRow(visit!.id);
    expect(row.seriesDetached).toBe(false);
    expect(ms(row.occurredAt)).toBe(ms(visit!.occurredAt));
    expect(googleStart(conn, `entry:${visit!.id}`)).toBe(ms(visit!.occurredAt));
  });

  it("puts back their move of a todo, even one assigned to them", async () => {
    const { owner, helper, group } = await easySetup();
    const dueOn = inDays(3).slice(0, 10);
    const todo = ok(
      await todoService.create(owner.ctx, {
        groupId: group.id,
        title: "Pick up groceries",
        dueOn,
        assigneeId: helper.user.id,
      }),
    )!;
    const conn = await connect(helper, group.id);
    await pull(conn);
    const uid = `todo:${todo.id}`;
    google.user.move(
      conn.calendarId,
      googleEventId(uid),
      { date: inDays(5).slice(0, 10) },
      { date: inDays(6).slice(0, 10) },
    );
    expect(await pull(conn)).toMatchObject({ applied: 0, overwritten: 1 });
    expect(ok(await todoService.getById(owner.ctx, todo.id))).toMatchObject({ dueOn });
    expect(eventOf(conn, uid).start).toEqual({ date: dueOn });
  });

  it("puts back everything by an Easy viewer, even a move of an event they made as a helper", async () => {
    const { owner, helper, group, event, membershipOf } = await easySetup();
    const mine = await event(helper, "Walk in the park");
    const { id } = await membershipOf(helper);
    ok(await careGroupMemberService.updateRole(owner.ctx, { id, role: "easy_viewer" }));
    const conn = await connect(helper, group.id);
    await pull(conn);
    move(conn, mine.id, mine.occurredAt);
    const made = eyeExam(conn);
    expect(await pull(conn)).toMatchObject({ applied: 0, overwritten: 2 });
    expect(ms((await entryRow(mine.id)).occurredAt)).toBe(ms(mine.occurredAt));
    expect(await eyeExams(group.id)).toEqual([]);
    expect(google.event(conn.calendarId, made.id)!.status).toBe("cancelled");
  });

  it("leaves no entry when its document is refused: the new event is put back", async () => {
    const { helper, group } = await easySetup();
    const conn = await connect(helper, group.id);
    await pull(conn);
    const made = eyeExam(conn);
    vi.mocked(noteDocumentService.create).mockResolvedValueOnce(
      newError({ code: "noteDocumentService:wrongKind" }),
    );
    expect(await pull(conn)).toMatchObject({ applied: 0, overwritten: 1 });
    expect(await eyeExams(group.id)).toEqual([]);
    expect(await documentsIn(group.id)).toEqual([]);
    expect(google.event(conn.calendarId, made.id)!.status).toBe("cancelled");
    expect(await linksOfEvent(conn, made.id)).toEqual([]);
  });

  it("leaves no entry when its document fails for now, and takes the event on the next pull", async () => {
    const { helper, group } = await easySetup();
    const conn = await connect(helper, group.id);
    await pull(conn);
    const made = eyeExam(conn);
    vi.mocked(noteDocumentService.create).mockResolvedValueOnce(newError({ code: "calendarSyncService:db" }));
    const failed = await calendarPullService.pullConnection(await connectionRow(conn.id), { client: google });
    expect(isError(failed) && failed.code).toBe("calendarSyncService:db");
    expect(await eyeExams(group.id)).toEqual([]);
    expect(google.event(conn.calendarId, made.id)!.status).toBe("confirmed");
    expect(await pull(conn)).toMatchObject({ applied: 1, overwritten: 0 });
    const [entry] = await eyeExams(group.id);
    expect(await documentsIn(group.id)).toMatchObject([{ id: entry!.id }]);
  });
});

describe("the sync token and the schedule", () => {
  it("recovers when Google asks for a full sync", async () => {
    const { caretaker, group, appointment } = await setup();
    const conn = await connect(caretaker, group.id);
    expect(await pull(conn)).toMatchObject({ fullSync: true });
    expect(await pull(conn)).toMatchObject({ fullSync: false, changes: 0 });

    google.expireSyncTokens();
    const start = plusHours(appointment.occurredAt, 1);
    google.user.move(
      conn.calendarId,
      googleEventId(`entry:${appointment.id}`),
      timed(start),
      timed(plusHours(start, 1)),
    );
    expect(await pull(conn)).toMatchObject({ fullSync: true, applied: 1 });
    expect(ms((await entryRow(appointment.id)).occurredAt)).toBe(ms(start));
    expect(await pull(conn)).toMatchObject({ fullSync: false, applied: 0 });
  });

  it("pulls each connection at most every 5 minutes", async () => {
    const { caretaker, owner, group } = await setup();
    const mine = await connect(caretaker, group.id);
    const theirs = await connect(owner, group.id);
    const now = new Date(Date.now() + 60 * DAY);
    // Other tests' connections share the database: keep them out of this sweep.
    await getDb()
      .update(googleCalendarConnectionSchema)
      .set({ lastPulledAt: new Date(now.getTime() + 365 * DAY).toISOString() })
      .where(notInArray(googleCalendarConnectionSchema.id, [mine.id, theirs.id]));
    const pulledAt = async (at: Date) => {
      const summary = ok(await calendarPullService.pullDue({ client: google, now: at }));
      await settled();
      const rows = await Promise.all([connectionRow(mine.id), connectionRow(theirs.id)]);
      return { pulled: summary.pulled, at: rows.map((c) => ms(c.lastPulledAt)) };
    };

    expect(await pulledAt(now)).toEqual({ pulled: 2, at: [now.getTime(), now.getTime()] });
    expect(await pulledAt(new Date(now.getTime() + 4 * 60_000))).toEqual({
      pulled: 0,
      at: [now.getTime(), now.getTime()],
    });
    const later = new Date(now.getTime() + 5 * 60_000);
    expect(await pulledAt(later)).toEqual({ pulled: 2, at: [later.getTime(), later.getTime()] });
  });

  it("claims no more connections than its limit, the longest waiting first, whatever the plan", async () => {
    const { owner, caretaker, viewer, group } = await setup();
    const conns: GoogleCalendarConnection[] = [];
    for (const member of [owner, caretaker, viewer]) conns.push(await connect(member, group.id));
    conns.sort((a, b) => (a.id < b.id ? -1 : 1));
    const now = new Date(Date.now() + 60 * DAY);
    // Other tests' connections share the database: keep them out of this sweep.
    await getDb()
      .update(googleCalendarConnectionSchema)
      .set({ lastPulledAt: new Date(now.getTime() + 365 * DAY).toISOString() })
      .where(
        notInArray(
          googleCalendarConnectionSchema.id,
          conns.map((c) => c.id),
        ),
      );
    // All due, by id: the second has waited longest, then the third, then the first.
    const waiting = [1, 3, 2].map((hours) => now.getTime() - hours * HOUR);
    for (const [i, conn] of conns.entries()) {
      await getDb()
        .update(googleCalendarConnectionSchema)
        .set({ lastPulledAt: new Date(waiting[i]!).toISOString() })
        .where(eq(googleCalendarConnectionSchema.id, conn.id));
    }

    const summary = ok(
      await withRerunPlan(googleCalendarConnectionSchema, () =>
        calendarPullService.pullDue({ client: google, now, limit: 1 }),
      ),
    );
    await settled();
    const rows = await Promise.all(conns.map((c) => connectionRow(c.id)));
    expect(rows.map((c) => ms(c.lastPulledAt))).toEqual([waiting[0], now.getTime(), waiting[2]]);
    expect(summary).toMatchObject({ pulled: 1, stopped: 0, failed: 0 });
  });

  it("stops a connection whose token Google refuses, and skips it after", async () => {
    const { caretaker, group } = await setup();
    const conn = await connect(caretaker, group.id);
    const [sealedRow] = await getDb()
      .select()
      .from(googleCalendarConnectionSchema)
      .where(eq(googleCalendarConnectionSchema.id, conn.id));
    google.revokeAccess(openGoogleToken(sealedRow!.refreshTokenSealed!, conn.id)!);
    expect(await pull(conn)).toEqual({ status: "stopped", error: "revoked" });
    expect((await connectionRow(conn.id)).lastError).toBe("revoked");
  });

  it("keeps the sync token through a passing failure, and takes the change on the next pull", async () => {
    const { caretaker, group, appointment } = await setup();
    const conn = await connect(caretaker, group.id);
    await pull(conn);
    const token = (await connectionRow(conn.id)).syncToken;
    const start = plusHours(appointment.occurredAt, 1);
    google.user.move(
      conn.calendarId,
      googleEventId(`entry:${appointment.id}`),
      timed(start),
      timed(plusHours(start, 1)),
    );
    google.failCalls(true);
    const failed = await calendarPullService.pullConnection(await connectionRow(conn.id), { client: google });
    expect(isError(failed) && failed.code).toBe("googleCalendar:failed");
    google.failCalls(false);
    const after = await connectionRow(conn.id);
    expect(after).toMatchObject({ syncToken: token, lastError: null });
    expect(await pull(conn)).toMatchObject({ applied: 1 });
  });

  it("does nothing without Google set up", async () => {
    expect(await calendarPullService.pullDue({ client: null })).toMatchObject({
      configured: false,
      pulled: 0,
    });
  });
});

/** The fake, with `act` run (awaited) inside the first `method` call on `calendarId`, before the call's answer comes back. */
const during = (
  method: "listChanges" | "listWindow",
  calendarId: string,
  act: () => Promise<unknown>,
  answer?: () => AppError,
): GoogleCalendarClient => {
  let acted = false;
  return {
    ...google,
    refresh: async (token) => {
      const session = await google.refresh(token);
      if (isError(session)) return session;
      const real = session[method] as (...args: unknown[]) => Promise<unknown>;
      const wrapped = async (...args: unknown[]) => {
        const result = await real(...args);
        if (acted || args[0] !== calendarId) return result;
        acted = true;
        await act();
        return answer ? answer() : result;
      };
      return { ...session, [method]: wrapped };
    },
  };
};

/** Run `work` in a transaction that commits only once another session waits for its locks. */
const heldUntilWaitedFor = (work: (tx: Tx) => Promise<unknown>) => {
  let started!: () => void;
  const locked = new Promise<void>((resolve) => (started = resolve));
  const committed = withTransaction(async (tx) => {
    const done = await work(tx);
    if (isError(done)) return done;
    const { rows } = await tx.execute(sql`SELECT pg_backend_pid() AS pid`);
    started();
    await vi.waitFor(
      async () => {
        const waiting = await getDb().execute(
          sql`SELECT 1 FROM pg_stat_activity WHERE ${rows[0]!.pid as number} = ANY(pg_blocking_pids(pid))`,
        );
        expect(waiting.rows.length).toBeGreaterThan(0);
      },
      { timeout: 10_000, interval: 20 },
    );
    return true;
  }).finally(() => started());
  return { locked, committed };
};

const linksOf = (conn: GoogleCalendarConnection) =>
  getDb().select().from(googleEventLinkSchema).where(eq(googleEventLinkSchema.connectionId, conn.id));
const jobsOf = (conn: GoogleCalendarConnection) =>
  getDb().select().from(calendarSyncJobSchema).where(eq(calendarSyncJobSchema.connectionId, conn.id));
const setDisabled = (userId: string, disabledAt: string | null) =>
  getDb().update(userSchema).set({ disabledAt }).where(eq(userSchema.id, userId));

describe("a pull under way", () => {
  /** A caretaker connected and pulled, who has since moved the appointment and made an event in Google. */
  const toPull = async () => {
    const world = await setup();
    const { caretaker, owner, group, appointment } = world;
    const { id } = await connect(caretaker, group.id, "robin");
    const conn = await connectionRow(id);
    await pull(conn);
    const start = plusHours(appointment.occurredAt, 2);
    google.user.move(
      conn.calendarId,
      googleEventId(`entry:${appointment.id}`),
      timed(start),
      timed(plusHours(start, 1)),
    );
    google.user.create(conn.calendarId, {
      summary: "Eye exam",
      start: timed(inDays(4, 20)),
      end: timed(inDays(4, 21)),
    });
    const [membership] = ok(
      await careGroupMemberService.list(system, {
        filter: {
          groupId: { type: "eq", value: group.id },
          userId: { type: "eq", value: caretaker.user.id },
        },
      }),
    ).data;
    return {
      ...world,
      conn: await connectionRow(conn.id),
      disconnect: async () => ok(await googleConnectionService.disconnect(caretaker.ctx as never, group.id)),
      remove: async () => ok(await careGroupMemberService.remove(owner.ctx, membership!.id)),
      lower: async () =>
        ok(await careGroupMemberService.updateRole(owner.ctx, { id: membership!.id, role: "viewer" })),
      membershipId: membership!.id,
    };
  };
  type World = Awaited<ReturnType<typeof toPull>>;

  const eyeExams = (groupId: string) =>
    getDb()
      .select()
      .from(timelineEntrySchema)
      .where(and(eq(timelineEntrySchema.groupId, groupId), eq(timelineEntrySchema.title, "Eye exam")));
  const nothingApplied = async ({ group, appointment }: World) => {
    expect(ms((await entryRow(appointment.id)).occurredAt)).toBe(ms(appointment.occurredAt));
    expect(await eyeExams(group.id)).toEqual([]);
  };
  const disconnected = async ({ conn }: World) => {
    expect(await linksOf(conn)).toEqual([]);
    expect(await jobsOf(conn)).toEqual([]);
    const row = await connectionRow(conn.id);
    expect(row).toMatchObject({
      refreshTokenSealed: null,
      syncToken: null,
      lastPulledAt: conn.lastPulledAt,
      lastCatchUpAt: conn.lastCatchUpAt,
      lastError: null,
      lastErrorAt: null,
    });
    expect(row.disconnectedAt).not.toBeNull();
  };
  const run = async (conn: GoogleCalendarConnection, client: GoogleCalendarClient) => {
    const result = await calendarPullService.pullConnection(conn, {
      client,
      now: new Date(Date.now() + 60_000),
    });
    await settled();
    return result;
  };

  it.each(["disconnect", "remove"] as const)(
    "applies nothing and keeps nothing after a %s while Google lists the changes",
    async (how) => {
      const world = await toPull();
      const result = await run(world.conn, during("listChanges", world.conn.calendarId, world[how]));
      await nothingApplied(world);
      await disconnected(world);
      expect(result).toEqual({ status: "skipped" });
    },
  );

  it("asks for no full sync after a disconnect", async () => {
    const world = await toPull();
    google.expireSyncTokens();
    const lists = google.calls.listChanges;
    const result = await run(world.conn, during("listChanges", world.conn.calendarId, world.disconnect));
    expect(google.calls.listChanges).toBe(lists + 1);
    await disconnected(world);
    expect(result).toEqual({ status: "skipped" });
  });

  it.each(["googleCalendar:revoked", "googleCalendar:failed"] as const)(
    "records no stop and no failure when the call in flight at a disconnect answers %s",
    async (code) => {
      const world = await toPull();
      const result = await run(
        world.conn,
        during("listChanges", world.conn.calendarId, world.disconnect, () => newError({ code })),
      );
      await disconnected(world);
      expect(result).toEqual({ status: "skipped" });
    },
  );

  it("applies nothing for an account disabled meanwhile, and keeps the sync token for when it's back", async () => {
    const world = await toPull();
    const { caretaker, conn } = world;
    const client = during("listChanges", conn.calendarId, () =>
      setDisabled(caretaker.user.id, new Date().toISOString()),
    );
    const result = await run(conn, client);
    await setDisabled(caretaker.user.id, null);
    await nothingApplied(world);
    expect(await connectionRow(conn.id)).toMatchObject({
      syncToken: conn.syncToken,
      lastPulledAt: conn.lastPulledAt,
    });
    expect(result).toEqual({ status: "skipped" });
    // Back, the next pull takes both changes.
    expect(await pull(conn)).toMatchObject({ applied: 2 });
  });

  it("takes the changes as a viewer when the role is lowered meanwhile: both are put back", async () => {
    const world = await toPull();
    const { conn } = world;
    const result = await run(conn, during("listChanges", conn.calendarId, world.lower));
    await nothingApplied(world);
    expect(result).toMatchObject({ status: "pulled", applied: 0, overwritten: 2 });
  });

  it("takes no event of the daily catch-up after a disconnect while Google lists its window", async () => {
    const world = await toPull();
    const { conn } = world;
    // The change list has already passed the new event, so only the catch-up sees it.
    const session = ok(await google.refresh(openGoogleToken(conn.refreshTokenSealed!, conn.id)!));
    const current = ok(await session.listChanges(conn.calendarId, null));
    if (current.fullSyncRequired) throw new Error("expected a token");
    await getDb()
      .update(googleCalendarConnectionSchema)
      .set({ syncToken: current.syncToken, lastCatchUpAt: null })
      .where(eq(googleCalendarConnectionSchema.id, conn.id));
    const due = await connectionRow(conn.id);
    const windows = google.calls.listWindow;
    const result = await run(due, during("listWindow", conn.calendarId, world.disconnect));
    expect(google.calls.listWindow).toBe(windows + 1);
    await nothingApplied(world);
    expect(await linksOf(conn)).toEqual([]);
    expect(await connectionRow(conn.id)).toMatchObject({ syncToken: null, lastCatchUpAt: null });
    expect(result).toEqual({ status: "skipped" });
  });

  it("doesn't stop a connection reconnected meanwhile when its old token fails", async () => {
    const { caretaker, group, conn } = await toPull();
    const client = during(
      "listChanges",
      conn.calendarId,
      () => connect(caretaker, group.id, "robin"),
      () => newError({ code: "googleCalendar:revoked" }),
    );
    const result = await run(conn, client);
    expect(await connectionRow(conn.id)).toMatchObject({ lastError: null, lastErrorAt: null });
    expect(result).toEqual({ status: "skipped" });
  });

  it.each(["disconnect", "removal", "disable"] as const)(
    "waits for a %s that hasn't committed, then applies nothing",
    async (how) => {
      const world = await toPull();
      const { caretaker, owner, group, conn, membershipId } = world;
      const work = (tx: Tx): Promise<unknown> =>
        how === "disconnect"
          ? googleConnectionService.disconnect({ ...caretaker.ctx, tx }, group.id)
          : how === "removal"
            ? careGroupMemberService.remove({ ...owner.ctx, tx }, membershipId)
            : Promise.resolve(
                tx
                  .update(userSchema)
                  .set({ disabledAt: new Date().toISOString() })
                  .where(eq(userSchema.id, caretaker.user.id)),
              );
      let committed: Promise<unknown> = Promise.resolve();
      const client = during("listChanges", conn.calendarId, async () => {
        const held = heldUntilWaitedFor(work);
        committed = held.committed;
        await held.locked;
      });
      const result = await run(conn, client);
      expect(await committed).toBe(true);
      await nothingApplied(world);
      if (how === "disable") await setDisabled(caretaker.user.id, null);
      else await disconnected(world);
      expect(result).toEqual({ status: "skipped" });
    },
  );

  it("holds a removal off until a change being applied has committed", async () => {
    const world = await toPull();
    const { group, caretaker } = world;
    const removed = heldUntilWaitedFor(async (tx) => {
      const role = await lockMember(tx, world.conn);
      expect(role).toBe("caretaker");
      return role;
    });
    await removed.locked;
    await world.remove();
    expect(await removed.committed).toBe(true);
    const left = await careGroupMemberModel.getRole(group.id, caretaker.user.id);
    expect(left).toBeNull();
    await settled();
  });
});

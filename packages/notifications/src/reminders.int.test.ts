import type * as Data from "@caretook/data";
import type { ApnsTransport } from "./push/apns";
import type { PushServices } from "./push/send";

import type { OutgoingMessage, Sender } from "./senders";

import {
  appSettingSchema,
  calendarReminderService,
  calendarSettingService,
  careGroupMemberService,
  contactMemberService,
  emailSuppressionService,
  entryProviderService,
  getDb,
  isError,
  notificationOutboxSchema as outbox,
  providerService,
  pushSubscriptionService,
  todoService,
  timelineEntryModel,
  timelineEntryService,
  userService,
} from "@caretook/data";
import { calendar, emails } from "@caretook/data/i18n/server";
import { DETAILS_CONSENT_VERSION, memberCalendarSettingSchema, sessionSchema } from "@caretook/data/schema";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGroup, createUser, ok, system } from "../../data/test/fixtures";
import { forgetFcmAccessToken } from "./push/fcm";
import { deliverDue, notify, purgeSent } from "./outbox";
import { NO_PUSH_DEVICES } from "./push/outboxPush";
import { handleReminderUnsubscribe, sweepReminders } from "./reminders";
import { createMemorySender } from "./senders";
import { addDays, dayInZone, zonedInstant } from "@caretook/data/domain";

// A hook that runs right after the sweep reads its inputs, in its transaction:
// a change committed there lands between that read and what the sweep does next.
const afterSweepRead = vi.hoisted(() => ({ run: null as (() => Promise<unknown>) | null }));
vi.mock("@caretook/data", async (importOriginal) => {
  const data = await importOriginal<typeof Data>();
  return {
    ...data,
    calendarReminderService: {
      ...data.calendarReminderService,
      reminderInputs: async (args: Parameters<typeof data.calendarReminderService.reminderInputs>[0]) => {
        const read = await data.calendarReminderService.reminderInputs(args);
        await afterSweepRead.run?.();
        return read;
      },
    },
  };
});
afterEach(() => {
  afterSweepRead.run = null;
});

// The reminder sweep on the test database, with the
// memory sender: a send goes once however often the cron runs, a moved
// visit sends again, the wording is generic until a member consents, a
// suppressed address is skipped, the unsubscribe link turns reminders off,
// and a former member gets nothing. Times are a few days ahead of the real
// clock (entries are made now), at fixed Los Angeles times. Made-up people.

const LA = "America/Los_Angeles";
const MINUTE = 60_000;
const DAY = dayInZone(new Date(Date.now() + 3 * 86_400_000), LA);
const at = (day: string, time: string) => zonedInstant(day, time, LA);
const NINE = at(DAY, "09:00");
const HOUR_BEFORE = new Date(NINE.getTime() - 60 * MINUTE);
const EVENING_BEFORE = at(addDays(DAY, -1), "18:00");
const plus = (d: Date, minutes: number) => new Date(d.getTime() + minutes * MINUTE);

const resetLastRun = () =>
  getDb().delete(appSettingSchema).where(eq(appSettingSchema.key, calendarReminderService.LAST_RUN_KEY));

// The sweep is global: it reads every group with reminders on and keeps one
// shared last-run time. So each test starts with no other group's reminders
// (earlier tests', other files') and no last run, and can't depend on a
// neighbour. A sweep does many sequential round trips, so under a loaded full
// check the 5 s default is too tight (a timed-out test keeps running and
// moves the shared last run under the next one): 30 s.
beforeEach(async () => {
  await getDb().delete(memberCalendarSettingSchema);
  await resetLastRun();
}, 30_000);

const setup = async () => {
  const ana = await createUser("ana");
  const ben = await createUser("ben");
  const cy = await createUser("cy");
  const { group, recipient } = await createGroup(ana, [
    { user: ben.user, role: "caretaker" },
    { user: cy.user, role: "viewer" },
  ]);
  const remindersOn = async (who: typeof ana, change: Record<string, unknown> = {}) =>
    ok(await calendarSettingService.update(who.ctx, group.id, { remindersOn: true, ...change }));
  const addAppointment = async (v: Record<string, unknown> = {}) => {
    const entry = ok(
      await timelineEntryService.create(ana.ctx, {
        groupId: group.id,
        kind: "event",
        title: "Dialysis",
        place: "Riverside Clinic",
        occurredAt: NINE.toISOString(),
        endsAt: plus(NINE, 60).toISOString(),
        timeZone: LA,
        ...v,
      } as never),
    );
    if (!entry) throw new Error("entry not readable");
    return entry;
  };
  return { ana, ben, cy, group, recipient, remindersOn, addAppointment };
};

/** Run the sweep at `now` and deliver what it queued to a fresh memory sender. */
const sweep = async (now: Date) => {
  const res = await sweepReminders(now, { deliver: false });
  if (isError(res)) throw new Error(String(res.code));
  const sender = createMemorySender();
  if (res.ids.length) {
    const delivered = await deliverDue({ ids: res.ids, sender });
    if (isError(delivered)) throw new Error(String(delivered.code));
  }
  return { ...res, sent: sender.sent };
};

const to = (sent: OutgoingMessage[], email: string) => sent.filter((m) => m.to === email);

type Text = { readonly [key: string]: string | Text };
/** A namespace's sentences, cut at their placeholders: English a Spanish email may not show. */
const pieces = (text: Text): string[] =>
  Object.values(text).flatMap((value) =>
    typeof value === "string"
      ? value
          .split(/\{\{\w+\}\}/)
          .map((piece) => piece.trim())
          .filter((piece) => piece.length >= 4)
      : pieces(value),
  );

describe("sweepReminders", { timeout: 30_000 }, () => {
  it("writes a member's reminder in their saved language, calendar text included", async () => {
    const { ana, ben, group, remindersOn, addAppointment } = await setup();
    ok(await userService.updateOwnPreferences(ana.ctx, { language: "es" }));
    const details = { detailsConsent: true, detailsConsentVersion: DETAILS_CONSENT_VERSION };
    await remindersOn(ana, { reminderLeads: [60], ...details });
    await remindersOn(ben, { reminderLeads: [60], ...details });
    const visit = await addAppointment();
    const provider = ok(
      await providerService.create(ana.ctx, {
        groupId: group.id,
        type: "clinician",
        name: "Dr. Rivera Example",
      }),
    );
    ok(
      await entryProviderService.link(ana.ctx, {
        groupId: group.id,
        entryId: visit.id,
        providerId: provider!.id,
      }),
    );

    const { sent } = await sweep(HOUR_BEFORE);
    const [spanish] = to(sent, ana.user.email);
    const [english] = to(sent, ben.user.email);
    expect(english?.html).toMatch(/<html[^>]*\slang="en"/);
    expect(spanish?.html).toMatch(/<html[^>]*\slang="es"/);
    expect(spanish?.text).toContain("Riverside Clinic");
    expect(spanish?.text).toContain("Dr. Rivera Example");
    const all = `${spanish!.subject}\n${spanish!.text}`;
    // No English sentence, the calendar's "Event for", "With" and "AM" included.
    for (const piece of [...pieces(emails.text), ...pieces(calendar.text)]) expect(all).not.toContain(piece);
    expect(all).not.toMatch(/\b[AP]M\b/);
  });

  it("sends each reminder once, however often or late the cron runs", async () => {
    const { ana, remindersOn, addAppointment } = await setup();
    await remindersOn(ana);
    await addAppointment();

    const first = await sweep(HOUR_BEFORE);
    const mine = to(first.sent, ana.user.email);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ name: "appointmentReminder" });
    // The next minute, the same minute again, and a run that lost its last-run time: nothing new.
    expect(to((await sweep(plus(HOUR_BEFORE, 1))).sent, ana.user.email)).toEqual([]);
    expect(to((await sweep(HOUR_BEFORE)).sent, ana.user.email)).toEqual([]);
    await resetLastRun();
    expect(to((await sweep(plus(HOUR_BEFORE, 2))).sent, ana.user.email)).toEqual([]);

    // The evening before, caught up 5 h late (the 1 h one isn't due yet).
    await resetLastRun();
    await sweep(plus(EVENING_BEFORE, -1));
    const late = to((await sweep(plus(EVENING_BEFORE, 5 * 60))).sent, ana.user.email);
    expect(late).toHaveLength(1);
  });

  it("queues a reminder that expires when its event starts", async () => {
    const { ana, remindersOn, addAppointment } = await setup();
    await remindersOn(ana, { reminderLeads: [60] });
    await addAppointment();

    const res = await sweepReminders(HOUR_BEFORE, { deliver: false });
    if (isError(res)) throw new Error(String(res.code));
    const rows = await getDb().select().from(outbox).where(inArray(outbox.id, res.ids));
    const mine = rows.filter((row) => row.recipient === ana.user.email);
    expect(mine).toHaveLength(1);
    expect(new Date(mine[0]?.expiresAt ?? 0).toISOString()).toBe(NINE.toISOString());
  });

  it("sends again when a visit moves, and nothing once it's cancelled", async () => {
    const { ana, remindersOn, addAppointment } = await setup();
    await remindersOn(ana, { reminderLeads: [60] });
    const visit = await addAppointment();
    expect(to((await sweep(HOUR_BEFORE)).sent, ana.user.email)).toHaveLength(1);

    // Moved to 10:00: its new 1 h reminder goes at 9:00.
    ok(
      await timelineEntryService.update(ana.ctx, visit.id, {
        occurredAt: plus(NINE, 60).toISOString(),
        endsAt: plus(NINE, 120).toISOString(),
      }),
    );
    expect(to((await sweep(NINE)).sent, ana.user.email)).toHaveLength(1);

    // Cancelled before its next reminder: none.
    const other = await addAppointment({ occurredAt: plus(NINE, 180).toISOString(), endsAt: null });
    ok(await timelineEntryService.update(ana.ctx, other.id, { cancelledAt: new Date().toISOString() }));
    expect(to((await sweep(plus(NINE, 120))).sent, ana.user.email)).toEqual([]);
  });

  it("says nothing but the kind, the time and a link until the member consents to details", async () => {
    const { ana, group, remindersOn, addAppointment } = await setup();
    await remindersOn(ana, { reminderLeads: [60] });
    const visit = await addAppointment();
    const provider = ok(
      await providerService.create(ana.ctx, {
        groupId: group.id,
        type: "clinician",
        name: "Dr. Rivera Example",
      }),
    );
    ok(
      await entryProviderService.link(ana.ctx, {
        groupId: group.id,
        entryId: visit.id,
        providerId: provider!.id,
      }),
    );

    const [generic] = to((await sweep(HOUR_BEFORE)).sent, ana.user.email);
    expect(generic?.subject).toMatch(/^Event for Edith Example · \w{3}, \w{3} \d+ · 9:00–10:00 AM P[SD]T$/);
    for (const part of [generic!.subject, generic!.text, generic!.html]) {
      expect(part).not.toContain("Dialysis");
      expect(part).not.toContain("Riverside");
      expect(part).not.toContain("Rivera");
    }
    expect(generic!.text).toMatch(/9:00–10:00 AM P[SD]T/);
    expect(generic!.html).toMatch(/9:00–10:00 AM P[SD]T/);
    expect(generic!.text).toContain(`/app/groups/${group.id}/entries/${visit.id}`);
    expect(generic!.headers).toMatchObject({ "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });

    // With consent: the title, place and provider.
    ok(
      await calendarSettingService.update(ana.ctx, group.id, {
        detailsConsent: true,
        detailsConsentVersion: DETAILS_CONSENT_VERSION,
      }),
    );
    const moved = plus(NINE, 30);
    ok(await timelineEntryService.update(ana.ctx, visit.id, { occurredAt: moved.toISOString() }));
    const [detailed] = to((await sweep(plus(moved, -60))).sent, ana.user.email);
    expect(detailed?.subject).toContain("Event for Edith Example: Dialysis");
    expect(detailed!.text).toContain("At Riverside Clinic");
    expect(detailed!.text).toContain("With Dr. Rivera Example");

    // The owners keep details private: generic again, consent or not.
    ok(await calendarSettingService.setDetailsAllowed(ana.ctx, group.id, false));
    const later = plus(NINE, 90);
    ok(
      await timelineEntryService.update(ana.ctx, visit.id, {
        occurredAt: later.toISOString(),
        endsAt: plus(later, 60).toISOString(),
      }),
    );
    const [forbidden] = to((await sweep(plus(later, -60))).sent, ana.user.email);
    expect(forbidden?.subject).not.toContain("Dialysis");
  });

  it("is generic when the consent wording changed, until the member agrees again", async () => {
    const { ana, group, remindersOn, addAppointment } = await setup();
    await remindersOn(ana, {
      reminderLeads: [60],
      detailsConsent: true,
      detailsConsentVersion: DETAILS_CONSENT_VERSION,
    });
    const visit = await addAppointment();
    await getDb()
      .update(memberCalendarSettingSchema)
      .set({ detailsConsentVersion: "2020-01-01" })
      .where(eq(memberCalendarSettingSchema.userId, ana.user.id));

    const [stale] = to((await sweep(HOUR_BEFORE)).sent, ana.user.email);
    for (const part of [stale!.subject, stale!.text, stale!.html]) {
      expect(part).not.toContain("Dialysis");
      expect(part).not.toContain("Riverside");
    }

    ok(
      await calendarSettingService.update(ana.ctx, group.id, {
        detailsConsent: true,
        detailsConsentVersion: DETAILS_CONSENT_VERSION,
      }),
    );
    const moved = plus(NINE, 30);
    ok(await timelineEntryService.update(ana.ctx, visit.id, { occurredAt: moved.toISOString() }));
    const [agreed] = to((await sweep(plus(moved, -60))).sent, ana.user.email);
    expect(agreed?.subject).toContain("Event for Edith Example: Dialysis");
  });

  it("sends nothing for a stored future note", async () => {
    const { ana, group, recipient, remindersOn } = await setup();
    await remindersOn(ana, { reminderLeads: [60] });
    ok(
      await timelineEntryModel.create({
        ...system,
        data: {
          groupId: group.id,
          recipientId: recipient.id,
          kind: "note",
          title: "Call the pharmacy",
          occurredAt: NINE.toISOString(),
          timeZone: LA,
        },
      }),
    );
    const { ids, sent } = await sweep(HOUR_BEFORE);
    expect(ids).toEqual([]);
    expect(to(sent, ana.user.email)).toEqual([]);
  });

  it("reminds a todo's assignee, and skips a suppressed address", async () => {
    const { ana, ben, cy, group, remindersOn, addAppointment } = await setup();
    await remindersOn(ana, { reminderLeads: [60] });
    await remindersOn(ben, { reminderLeads: [60] });
    await remindersOn(cy, { reminderLeads: [60] });
    await addAppointment();
    ok(
      await todoService.create(ana.ctx, {
        groupId: group.id,
        title: "Pick up the prescription",
        assigneeId: ben.user.id,
        dueOn: DAY,
        dueTime: "09:00",
      }),
    );
    ok(await emailSuppressionService.suppress(cy.user.email, "bounce", `evt-${randomUUID()}`));

    const { ids, sent } = await sweep(HOUR_BEFORE);
    expect(to(sent, ana.user.email).map((m) => m.name)).toEqual(["appointmentReminder"]);
    expect(
      to(sent, ben.user.email)
        .map((m) => m.name)
        .sort(),
    ).toEqual(["appointmentReminder", "todoDue"]);
    const todo = to(sent, ben.user.email).find((m) => m.name === "todoDue");
    expect(todo?.subject).toMatch(/^Todo for Edith Example · \w{3}, \w{3} \d+ · 9:00 AM P[SD]T$/);
    expect(todo?.text).not.toContain("prescription");
    // Cy's was queued and then skipped, not sent.
    expect(to(sent, cy.user.email)).toEqual([]);
    const rows = await getDb().select().from(outbox).where(inArray(outbox.id, ids));
    expect(rows.filter((r) => r.recipient === cy.user.email).map((r) => [r.status, r.lastError])).toEqual([
      ["skipped", "suppressed"],
    ]);
  });

  it("reminds a subtask's assignee: subtasks leave calendars, not reminders", async () => {
    const { ana, ben, group, remindersOn } = await setup();
    await remindersOn(ben, { reminderLeads: [60] });
    const parent = ok(
      await todoService.create(ana.ctx, {
        groupId: group.id,
        title: "Get the house ready",
        assigneeId: ana.user.id,
        dueOn: addDays(DAY, 1),
      }),
    )!;
    const step = ok(
      await todoService.create(ana.ctx, {
        groupId: group.id,
        parentId: parent.id,
        title: "Fit the grab bar",
        assigneeId: ben.user.id,
        dueOn: DAY,
        dueTime: "09:00",
      }),
    )!;

    const mine = to((await sweep(HOUR_BEFORE)).sent, ben.user.email);
    expect(mine.map((m) => m.name)).toEqual(["todoDue"]);
    expect(mine[0]!.text).toContain(`/app/groups/${group.id}/todos/${step.id}`);
  });

  it("reminds the member of what the saved person linked to them has, once, and not once unlinked", async () => {
    const { ana, ben, group, remindersOn } = await setup();
    await remindersOn(ben, { reminderLeads: [60] });
    const saved = ok(
      await providerService.create(ana.ctx, { groupId: group.id, type: "friend", name: "Ben B." }),
    )!;
    const link = { groupId: group.id, contactId: saved.id };
    ok(await contactMemberService.link(ana.ctx, { ...link, userId: ben.user.id }));
    const due = { groupId: group.id, contactId: saved.id, dueOn: DAY };
    ok(await todoService.create(ana.ctx, { ...due, title: "Pick up the walker", dueTime: "09:00" }));
    ok(await todoService.create(ana.ctx, { ...due, title: "Return the ramp", dueTime: "11:00" }));
    expect(to((await sweep(HOUR_BEFORE)).sent, ben.user.email).map((m) => m.name)).toEqual(["todoDue"]);
    expect((await sweep(plus(HOUR_BEFORE, 15))).sent).toEqual([]);

    ok(await contactMemberService.unlink(ana.ctx, link));
    expect((await sweep(plus(HOUR_BEFORE, 120))).sent).toEqual([]);
  });

  it("turns reminders off from the email's unsubscribe link", async () => {
    const { ana, group, remindersOn, addAppointment } = await setup();
    await remindersOn(ana);
    await addAppointment();
    const [message] = to((await sweep(EVENING_BEFORE)).sent, ana.user.email);
    expect(message).toBeDefined();
    const header = message?.headers?.["List-Unsubscribe"] ?? "";
    const url = new URL(header.slice(1, -1));
    expect(message!.text).toContain(url.toString());
    const token = url.pathname.split("/").at(-1)!;

    // Opening it asks first and changes nothing; a forged one is refused.
    const asked = await handleReminderUnsubscribe(new Request(url, { method: "GET" }), token);
    expect(asked.status).toBe(200);
    expect(await asked.text()).toContain('<form method="post">');
    expect(ok(await calendarSettingService.get(ana.ctx, group.id)).remindersOn).toBe(true);
    // Change the signature's first character: every bit of it counts (the last one carries only 4).
    const sigAt = token.lastIndexOf(".") + 1;
    const forged = `${token.slice(0, sigAt)}${token[sigAt] === "A" ? "B" : "A"}${token.slice(sigAt + 1)}`;
    expect((await handleReminderUnsubscribe(new Request(url, { method: "POST" }), forged)).status).toBe(404);

    // A mail app's one-click POST turns them off; the 1 h reminder doesn't come.
    const res = await handleReminderUnsubscribe(
      new Request(url, { method: "POST", body: "List-Unsubscribe=One-Click" }),
      token,
    );
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("Reminder emails are off");
    expect(ok(await calendarSettingService.get(ana.ctx, group.id)).remindersOn).toBe(false);
    expect(to((await sweep(HOUR_BEFORE)).sent, ana.user.email)).toEqual([]);

    // The pages are in the member's saved language.
    ok(await userService.updateOwnPreferences(ana.ctx, { language: "es" }));
    const inSpanish = await (
      await handleReminderUnsubscribe(new Request(url, { method: "GET" }), token)
    ).text();
    expect(inSpanish).toContain('<html lang="es">');
  });

  it("sends nothing to someone who left the group", async () => {
    const { ana, ben, remindersOn, addAppointment, group } = await setup();
    await remindersOn(ana, { reminderLeads: [60] });
    await remindersOn(ben, { reminderLeads: [60] });
    await addAppointment();
    ok(await careGroupMemberService.leave(ben.ctx, group.id));
    const { sent } = await sweep(HOUR_BEFORE);
    expect(to(sent, ana.user.email)).toHaveLength(1);
    expect(to(sent, ben.user.email)).toEqual([]);
  });
});

// A detailed reminder whose first send failed is retried for a while: by then
// its member may have lost access, consent or their reminders, or the owners
// may have kept details in. The retry must not send it.
describe("a queued reminder after its member's access or consent ends", { timeout: 30_000 }, () => {
  type World = Awaited<ReturnType<typeof setup>>;
  const revocations: [string, (w: World) => Promise<unknown>][] = [
    ["leaves the group", (w) => careGroupMemberService.leave(w.ben.ctx, w.group.id)],
    [
      "withdraws details consent",
      (w) => calendarSettingService.update(w.ben.ctx, w.group.id, { detailsConsent: false }),
    ],
    [
      "turns reminders off",
      (w) => calendarSettingService.update(w.ben.ctx, w.group.id, { remindersOn: false }),
    ],
    [
      "unsubscribes",
      (w) =>
        calendarSettingService.unsubscribeReminders(
          calendarSettingService.unsubscribeToken(w.ben.user.id, w.group.id)!,
        ),
    ],
    [
      "has details turned off by an owner",
      (w) => calendarSettingService.setDetailsAllowed(w.ana.ctx, w.group.id, false),
    ],
  ];

  const consent = { detailsConsent: true, detailsConsentVersion: DETAILS_CONSENT_VERSION };

  /** Ben's 1 h reminder (detailed unless `plain`), queued and failed once: the row's id. */
  const failedOnce = async (w: World, { plain = false } = {}) => {
    await w.remindersOn(w.ben, { reminderLeads: [60], ...(plain ? {} : consent) });
    await w.addAppointment();
    const res = await sweepReminders(HOUR_BEFORE, { deliver: false });
    if (isError(res)) throw new Error(String(res.code));
    const rows = await getDb().select().from(outbox).where(inArray(outbox.id, res.ids));
    const id = rows.find((row) => row.recipient === w.ben.user.email)!.id;
    const failing = createMemorySender({ fail: () => true });
    ok(await deliverDue({ ids: [id], sender: failing }));
    expect(failing.sent).toEqual([]);
    return id;
  };

  const retryNow = (id: string) =>
    getDb()
      .update(outbox)
      .set({ nextAttemptAt: sql`now()` })
      .where(eq(outbox.id, id));

  it.each(revocations)("sends nothing once the member %s", async (_, revoke) => {
    const w = await setup();
    const id = await failedOnce(w);
    const [queued] = await getDb().select().from(outbox).where(eq(outbox.id, id));
    expect(queued?.status).toBe("pending");
    expect(queued?.text).toContain("Riverside Clinic");

    ok(await revoke(w));
    await retryNow(id);
    const sender = createMemorySender();
    ok(await deliverDue({ ids: [id], sender }));
    expect(sender.sent).toEqual([]);
    const [row] = await getDb().select().from(outbox).where(eq(outbox.id, id));
    expect(row?.status).toBe("skipped");
    expect(row?.text).not.toContain("Riverside Clinic");
  });

  // Withdrawing consent ends details, not the reminder: a plain one queued
  // before the member agreed, or a detailed one, goes on the next sweep, plain.
  it.each([
    ["plain", true],
    ["detailed", false],
  ])(
    "still sends a queued %s reminder, without details, once the member withdraws consent",
    async (_, plain) => {
      const w = await setup();
      const id = await failedOnce(w, { plain });
      if (plain) ok(await calendarSettingService.update(w.ben.ctx, w.group.id, consent));
      await retryNow(id);

      ok(await calendarSettingService.update(w.ben.ctx, w.group.id, { detailsConsent: false }));
      const mine = to((await sweep(plus(HOUR_BEFORE, 1))).sent, w.ben.user.email);
      expect(mine).toHaveLength(1);
      for (const part of [mine[0]!.subject, mine[0]!.text, mine[0]!.html]) {
        expect(part).not.toContain("Dialysis");
        expect(part).not.toContain("Riverside");
      }
    },
  );

  it("resends without details when consent is withdrawn after the sweep read it", async () => {
    const w = await setup();
    const id = await failedOnce(w);
    await retryNow(id);
    afterSweepRead.run = async () => {
      afterSweepRead.run = null;
      ok(await calendarSettingService.update(w.ben.ctx, w.group.id, { detailsConsent: false }));
    };
    await sweep(plus(HOUR_BEFORE, 1));
    // The row the withdrawal set aside, queued again by that same sweep: plain.
    const [row] = await getDb().select().from(outbox).where(eq(outbox.id, id));
    expect(row?.text).not.toBe("");
    for (const part of [row!.subject, row!.text, row!.html]) {
      expect(part).not.toContain("Dialysis");
      expect(part).not.toContain("Riverside");
    }
  });

  // Each lands after the sweep read who wants reminders, before it queues any.
  it.each(revocations)("keeps to it when the member %s while the sweep runs", async (what, revoke) => {
    const w = await setup();
    await w.remindersOn(w.ben, { reminderLeads: [60], ...consent });
    await w.addAppointment();
    afterSweepRead.run = async () => {
      afterSweepRead.run = null;
      ok(await revoke(w));
    };
    const { sent } = await sweep(HOUR_BEFORE);
    // Without consent, or with details kept in, the reminder still goes, plain.
    const plain = what.includes("details");
    expect(to(sent, w.ben.user.email)).toHaveLength(plain ? 1 : 0);
    for (const message of sent) expect(JSON.stringify(message)).not.toMatch(/Dialysis|Riverside/);
  });

  it("sends nothing claimed in the same sweep once it's revoked mid-sweep", async () => {
    const w = await setup();
    const id = await failedOnce(w);
    // An unrelated message claimed first: while it goes out, the member withdraws consent.
    const first = ok(
      await notify("testMessage", {
        to: w.ana.user.email,
        data: { name: "Ana", message: "First in line" },
        idempotencyKey: `test:${randomUUID()}`,
        deliver: false,
      }),
    );
    await getDb()
      .update(outbox)
      .set({ nextAttemptAt: sql`now() - interval '1 hour'` })
      .where(eq(outbox.id, first.id));
    await retryNow(id);
    const memory = createMemorySender();
    const sender: Sender = {
      name: "memory",
      send: async (message) => {
        if (message.to === w.ana.user.email)
          ok(await calendarSettingService.update(w.ben.ctx, w.group.id, { detailsConsent: false }));
        return memory.send(message);
      },
    };
    ok(await deliverDue({ ids: [first.id, id], sender }));
    expect(to(memory.sent, w.ben.user.email)).toEqual([]);
    expect(to(memory.sent, w.ana.user.email)).toHaveLength(1);
  });
});

// A reminder pushed to a member's phone or browser: beside the email, for an
// appointment only, to each device with reminders on, in words that say when
// and never what. The services are stand-ins: nothing leaves the machine.
describe("reminder pushes", { timeout: 30_000 }, () => {
  type Person = Awaited<ReturnType<typeof createUser>>;
  /** `who`'s device with reminders on, tied to a sign-in of theirs. */
  const phoneOf = async (who: Person, kind: "apns" | "web" | "fcm" = "apns") => {
    const sessionId = randomUUID();
    await getDb()
      .insert(sessionSchema)
      .values({
        id: sessionId,
        userId: who.user.id,
        token: `fictional-${sessionId}`,
        expiresAt: new Date("2099-01-01T00:00:00Z"),
      });
    const device =
      kind === "apns"
        ? { kind, token: randomUUID().replaceAll("-", "").repeat(2), environment: "sandbox" as const }
        : kind === "fcm"
          ? { kind, token: `fictional:${randomUUID()}` }
          : {
              kind,
              endpoint: `https://web.push.apple.com/fictional-${randomUUID()}`,
              keys: { p256dh: "B".repeat(87), auth: "B".repeat(22) },
            };
    const ctx = { authUser: { ...who.ctx.authUser, sessionId } };
    ok(await pushSubscriptionService.register(ctx, device));
    return device;
  };
  /** Stand-in services: what each phone and browser got, and what Apple answers. */
  const services = (apple: { status: number; body: string } = { status: 200, body: "" }) => {
    const apns = vi.fn<ApnsTransport>().mockResolvedValue(apple);
    const webPush = vi.fn().mockResolvedValue({});
    const key = generateKeyPairSync("ec", { namedCurve: "P-256" });
    return {
      apns,
      webPush,
      push: {
        web: { publicKey: "fictional-public", privateKey: "fictional-private" },
        apns: {
          p8: key.privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
          keyId: "KEY1234567",
          teamId: "TEAM123456",
        },
        fcm: null,
        transports: { apns, webPush },
      },
    };
  };
  const pushSweep = async (now: Date, push: PushServices) => {
    const res = await sweepReminders(now, { deliver: false });
    if (isError(res)) throw new Error(String(res.code));
    const sender = createMemorySender();
    const delivered = await deliverDue({ ids: res.ids, sender, push });
    if (isError(delivered)) throw new Error(String(delivered.code));
    return { ...res, sent: sender.sent };
  };
  const pushRows = (ids: string[]) =>
    getDb()
      .select()
      .from(outbox)
      .where(and(inArray(outbox.id, ids), eq(outbox.channel, "push")));

  it("pushes an appointment's reminder to each of the member's devices, beside the email, saying only when", async () => {
    const { ana, ben, group, remindersOn, addAppointment } = await setup();
    await remindersOn(ana, { reminderLeads: [60] });
    await remindersOn(ben, { reminderLeads: [60] });
    await addAppointment();
    const phone = await phoneOf(ana);
    await phoneOf(ana, "web");
    const { apns, webPush, push } = services();

    const { ids, sent, pushed } = await pushSweep(HOUR_BEFORE, push);
    expect(pushed).toBe(1);
    expect(to(sent, ana.user.email)).toHaveLength(1);
    expect(to(sent, ben.user.email)).toHaveLength(1);
    expect(apns).toHaveBeenCalledOnce();
    expect(webPush).toHaveBeenCalledOnce();
    const request = apns.mock.calls[0]![0];
    expect(request.path).toBe(`/3/device/${phone.token}`);
    const body = JSON.parse(request.body) as {
      aps: { alert: { title: string; body: string } };
      path: string;
    };
    expect(body.aps.alert.title).toBe("Caretook reminder");
    expect(body.aps.alert.body).toMatch(/^Event .* at 9:00 AM$/);
    expect(body.path).toContain(`/app/groups/${group.id}`);
    for (const secret of ["Dialysis", "Riverside", "Edith"]) expect(request.body).not.toContain(secret);
    expect((await pushRows(ids)).map((r) => [r.recipientUserId, r.status])).toEqual([[ana.user.id, "sent"]]);

    // The cron again: nothing new.
    expect((await pushSweep(plus(HOUR_BEFORE, 1), push)).pushed).toBe(0);
  });

  it("pushes a todo's reminder to its assignee's phone beside the email, never its title", async () => {
    const { ana, ben, group, remindersOn } = await setup();
    await remindersOn(ana, { reminderLeads: [60] });
    await remindersOn(ben, { reminderLeads: [60] });
    const todo = ok(
      await todoService.create(ana.ctx, {
        groupId: group.id,
        title: "Pick up the prescription",
        assigneeId: ana.user.id,
        dueOn: DAY,
        dueTime: "09:00",
      }),
    )!;
    await phoneOf(ana);
    await phoneOf(ben);
    const { apns, push } = services();
    const { ids, sent, pushed } = await pushSweep(HOUR_BEFORE, push);
    expect(to(sent, ana.user.email).map((m) => m.name)).toEqual(["todoDue"]);
    expect(pushed).toBe(1);
    expect(apns).toHaveBeenCalledOnce();
    const request = apns.mock.calls[0]![0].body;
    const body = JSON.parse(request) as { aps: { alert: { body: string } }; path: string };
    expect(body.aps.alert.body).toMatch(/^Todo due .*9:00 AM$/);
    expect(body.path).toContain(`/app/groups/${group.id}/todos/${todo.id}`);
    expect(request).not.toContain("prescription");
    expect((await pushRows(ids)).map((r) => [r.recipientUserId, r.name])).toEqual([[ana.user.id, "todoDue"]]);
    expect((await pushSweep(plus(HOUR_BEFORE, 1), push)).pushed).toBe(0);
  });

  it("deletes a device Apple says is gone, and skips the push when none is left", async () => {
    const { ana, remindersOn, addAppointment } = await setup();
    await remindersOn(ana, { reminderLeads: [60] });
    await addAppointment();
    await phoneOf(ana);
    const { push } = services({ status: 410, body: '{"reason":"Unregistered"}' });
    const { ids } = await pushSweep(HOUR_BEFORE, push);
    expect((await pushRows(ids)).map((r) => [r.status, r.lastError])).toEqual([["skipped", NO_PUSH_DEVICES]]);
    expect(ok(await pushSubscriptionService.reminderDevicesOf(ana.user.id))).toEqual([]);
  });

  describe("with two devices, one of them failing", () => {
    const TAKEN = { status: 200, body: "" };
    const BUSY = { status: 503, body: '{"reason":"ServiceUnavailable"}' };
    /** Ana's iPhone takes the push and her second one answers `second`; the row after a first delivery. */
    const twoPhones = async (second: { status: number; body: string }) => {
      const { ana, remindersOn, addAppointment } = await setup();
      await remindersOn(ana, { reminderLeads: [60] });
      await addAppointment();
      const [good, bad] = [await phoneOf(ana), await phoneOf(ana)];
      const { apns, push } = services();
      const answers = { second };
      apns.mockImplementation((request) =>
        Promise.resolve(request.path.endsWith(bad.token!) ? answers.second : TAKEN),
      );
      const { ids } = await pushSweep(HOUR_BEFORE, push);
      const [row] = await pushRows(ids);
      /** Make the row due again (with `set`) and deliver it; resolves with it, and which phones were called. */
      const again = async (set: Partial<typeof outbox.$inferInsert> = {}) => {
        await getDb()
          .update(outbox)
          .set({ nextAttemptAt: sql`now()`, ...set })
          .where(eq(outbox.id, row!.id));
        apns.mockClear();
        ok(await deliverDue({ ids: [row!.id], sender: createMemorySender(), push }));
        const called = apns.mock.calls.map(([r]) => (r.path.endsWith(bad.token!) ? "second" : "first"));
        return { called, row: (await pushRows([row!.id]))[0]! };
      };
      expect(good.token).not.toBe(bad.token);
      return { row: row!, again, answers, push };
    };
    const FAR = "2099-01-01T00:00:00Z";

    it("tries again only the one that missed it, then is sent", async () => {
      const { row, again, answers } = await twoPhones(BUSY);
      expect([row.status, row.pushedDeviceIds.length]).toEqual(["pending", 1]);
      answers.second = TAKEN;
      const next = await again({ expiresAt: FAR });
      expect(next.called).toEqual(["second"]);
      expect([next.row.status, next.row.pushedDeviceIds.length]).toEqual(["sent", 2]);
    });

    it.each([
      ["at its last try", { expiresAt: FAR, attempts: 7 }, ["second"]],
      ["when a retry would come too late", { expiresAt: sql`now() + interval '5 seconds'` }, ["second"]],
      ["when its time is past", { expiresAt: sql`now() - interval '1 second'` }, []],
    ])("ends as sent %s, the other never taking it", async (_name, set, called) => {
      const { again } = await twoPhones(BUSY);
      const next = await again(set as Partial<typeof outbox.$inferInsert>);
      expect([next.called, next.row.status]).toEqual([called, "sent"]);
    });

    it("tries an Android phone again when Google was busy, the iPhone having it", async () => {
      const { ana, remindersOn, addAppointment } = await setup();
      await remindersOn(ana, { reminderLeads: [60] });
      await addAppointment();
      await phoneOf(ana);
      await phoneOf(ana, "fcm");
      const { push } = services();
      const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
      forgetFcmAccessToken();
      const { ids } = await pushSweep(HOUR_BEFORE, {
        ...push,
        fcm: {
          projectId: "fictional",
          clientEmail: "push@fictional.example",
          privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
        },
        transports: { ...push.transports, fetch: () => Promise.resolve(new Response("", { status: 503 })) },
      });
      const [row] = await pushRows(ids);
      expect([row!.status, row!.pushedDeviceIds.length]).toEqual(["pending", 1]);
    });

    it("is sent at once beside a device whose key is missing", async () => {
      const { ana, remindersOn, addAppointment } = await setup();
      await remindersOn(ana, { reminderLeads: [60] });
      await addAppointment();
      await phoneOf(ana);
      await phoneOf(ana, "web");
      const { push } = services();
      const { ids } = await pushSweep(HOUR_BEFORE, { ...push, web: null });
      expect((await pushRows(ids)).map((r) => r.status)).toEqual(["sent"]);
    });

    it("fails for good when none ever takes it", async () => {
      const { ana, remindersOn, addAppointment } = await setup();
      await remindersOn(ana, { reminderLeads: [60] });
      await addAppointment();
      await phoneOf(ana);
      const down = services(BUSY);
      const failing = await pushSweep(HOUR_BEFORE, down.push);
      expect((await pushRows(failing.ids)).map((r) => r.status)).toEqual(["pending"]);
      await getDb()
        .update(outbox)
        .set({ nextAttemptAt: sql`now()`, attempts: 7, expiresAt: FAR })
        .where(inArray(outbox.id, failing.ids));
      ok(await deliverDue({ ids: failing.ids, sender: createMemorySender(), push: down.push }));
      expect((await pushRows(failing.ids)).map((r) => r.status)).toEqual(["failed"]);
    });
  });

  it("skips a push whose words have stopped being true, and purges it like an email", async () => {
    const { ana, remindersOn, addAppointment } = await setup();
    await remindersOn(ana, { reminderLeads: [60] });
    await addAppointment();
    await phoneOf(ana);
    const res = await sweepReminders(HOUR_BEFORE, { deliver: false });
    if (isError(res)) throw new Error(String(res.code));
    const [row] = await pushRows(res.ids);
    expect(Date.parse(row!.expiresAt!)).toBe(NINE.getTime());
    await getDb()
      .update(outbox)
      .set({ expiresAt: sql`now() - interval '1 second'` })
      .where(eq(outbox.id, row!.id));
    const { apns, push } = services();
    ok(await deliverDue({ ids: [row!.id], sender: createMemorySender(), push }));
    expect(apns).not.toHaveBeenCalled();
    expect(await pushRows([row!.id])).toMatchObject([{ status: "skipped", lastError: "expired" }]);
    await getDb()
      .update(outbox)
      .set({ sentAt: sql`now() - interval '31 days'` })
      .where(eq(outbox.id, row!.id));
    ok(await purgeSent());
    expect(await pushRows([row!.id])).toEqual([]);
  });

  it("stops a queued push with the email when the member turns reminders off", async () => {
    const { ana, group, remindersOn, addAppointment } = await setup();
    await remindersOn(ana, { reminderLeads: [60] });
    await addAppointment();
    await phoneOf(ana);
    const res = await sweepReminders(HOUR_BEFORE, { deliver: false });
    if (isError(res)) throw new Error(String(res.code));
    ok(await calendarSettingService.update(ana.ctx, group.id, { remindersOn: false }));
    const { apns, push } = services();
    ok(await deliverDue({ ids: res.ids, sender: createMemorySender(), push }));
    expect(apns).not.toHaveBeenCalled();
    expect((await pushRows(res.ids)).map((r) => r.status)).toEqual(["skipped"]);
  });
});

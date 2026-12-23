import type { ReminderGroupInputs, Tx } from "@caretook/data";
import type { ShareLevel } from "@caretook/data/schema";
import type { ReminderEmailData } from "./templates/reminders";
import type { Sender } from "./senders";

import {
  calendarReminderService,
  DEFAULT_LANGUAGE,
  calendarSettingService,
  dbMayFail,
  isError,
  logError,
  newError,
  notificationOutboxSchema as outbox,
  pushSubscriptionService,
  retryOnDeadlock,
  txOrDb,
  withTransaction,
} from "@caretook/data";
import { createHash } from "node:crypto";
import { and, eq, gt, like } from "drizzle-orm";
import { shareLevel } from "@caretook/data/schema";
import { deliverSoon, notify, requeueSkipped } from "./outbox";
import { notifyPush } from "./push/outboxPush";
import { emailWords } from "./render";
import { reminderUnsubscribePath } from "./templates/reminders";
import type { ReminderItem, ReminderSend } from "@caretook/data/domain";
import {
  calendarItems,
  calendarText,
  holderIdOf,
  planReminders,
  readReminderKey,
  REMINDER_LEADS,
  reminderKey,
  reminderPushText,
  reminderPushUntil,
} from "@caretook/data/domain";
import type { Words } from "@caretook/data/i18n";
import { emails, ENGLISH } from "@caretook/data/i18n";

// The reminder sweep, the calendar cron's first
// step. Each run, in one transaction: lock `calendars.lastReminderRunAt`,
// read every group where a member has reminders on, plan the sends due
// since the last run (`planReminders`: at most 6 h back), queue each through
// `notify` (its key makes a repeat run queue nothing), and record this run.
// A reminder put aside when its member withdrew details consent is written
// again without details and queued under its old key, while its
// item is still ahead, unmoved, and theirs to be reminded of.
// Before a group's are queued, who wants them and what they may say is read
// again under locks, so a switch, a leave or a withdrawal that came meanwhile
// counts; one that comes later waits, then stops what was queued.
// Delivery starts after the commit. Each is in the member's saved language.
// Each is also pushed to the member's devices with reminders on: its own row, keyed `<email's key>:push`
// so whatever stops the email's reminders stops it too, and its words only
// the day and time.
// Members have no zone of their own yet, so the recipient's zone is theirs.

/** How far ahead items are read: an evening-before reminder can be 31 h ahead of its item. */
export const REMINDER_LOOKAHEAD_MS = 48 * 60 * 60_000;

export type ReminderSweepResult = {
  groups: number;
  planned: number;
  queued: number;
  /** Of `queued`, the pushes (beside their emails). */
  pushed: number;
  /** Reminders put aside on withdrawn consent and queued again (in `ids` too). */
  requeued: number;
  /** Sends whose data didn't render (logged, skipped). */
  failed: number;
  /** This run's queued outbox rows (delivered after the commit unless `deliver: false`). */
  ids: string[];
};

/** A send's email: generic or detailed per `level`, its times in the member's zone, in `words` (English by default). */
export const reminderEmailData = (
  send: Pick<ReminderSend, "item" | "timeZone">,
  level: ShareLevel,
  unsubscribePath: string,
  words: Words = ENGLISH,
): ReminderEmailData => {
  const text = calendarText(send.item, level, send.timeZone, words);
  return {
    summary: text.summary,
    when: text.when,
    location: text.location,
    providers: level === "details" ? [...send.item.providers] : [],
    recipientName: send.item.recipientName,
    itemPath: send.item.appUrl,
    unsubscribePath,
  };
};

/**
 * A reminder push's tag: the same for every reminder of one item, so a newer
 * one replaces the shown one. Short and URL-safe, as web push's topic must be;
 * a digest, so it names nothing.
 */
const pushTag = (uid: string) => createHash("sha256").update(uid).digest("base64url").slice(0, 24);

/** One group's items in the window, as the planner reads them (links as app paths). */
const itemsOf = (group: ReminderGroupInputs, from: Date, to: Date): ReminderItem[] => {
  const made = new Map<string, string>();
  for (const e of group.entries) made.set(`entry:${e.id}`, e.createdAt);
  for (const t of group.todos) made.set(`todo:${t.id}`, t.createdAt);
  return calendarItems({
    entries: group.entries,
    todos: group.todos,
    recipient: group.recipient,
    from,
    to,
    appUrl: "",
  }).map((item) => ({ ...item, createdAt: made.get(item.uid) ?? item.start }));
};

/** The reminders put aside on withdrawn consent whose item hasn't started by `now`. */
const putAsideReminders = (tx: Tx, now: Date) =>
  dbMayFail(
    () =>
      txOrDb(tx)
        .select({ id: outbox.id, key: outbox.idempotencyKey })
        .from(outbox)
        .where(
          and(
            eq(outbox.channel, "email"),
            eq(outbox.status, "skipped"),
            eq(outbox.lastError, calendarSettingService.DETAILS_WITHDRAWN),
            like(outbox.idempotencyKey, "reminder:%"),
            gt(outbox.expiresAt, now.toISOString()),
          ),
        ),
    "calendarReminderService:query",
  );

/**
 * The item a put-aside reminder `key` of `userId`'s is for, while it would
 * still remind them: not cancelled or moved (its start is in the key), the
 * todo still theirs, the appointment not muted.
 */
const putAsideItem = (group: ReminderGroupInputs, items: ReminderItem[], userId: string, key: string) =>
  items.find((item) => {
    if (item.status === "cancelled") return false;
    if (item.kind === "todo") {
      const todo = group.todos.find((t) => t.id === item.source.id);
      if (!todo || holderIdOf(todo) !== userId) return false;
    } else if (
      group.overrides.some((o) => o.userId === userId && o.entryId === item.source.id && o.mode === "mute")
    )
      return false;
    return REMINDER_LEADS.some(
      (lead) =>
        reminderKey({ userId, groupId: group.groupId, uid: item.uid, lead, start: item.start }) === key,
    );
  });

/**
 * One run: plan and queue the reminders due in `(lastRun, now]`. Returns
 * what it did, or an error when the reads or the outbox fail (nothing is
 * recorded then, so the next run catches up). Run again after a deadlock: an
 * account's deletion locks its row, then its groups; this, the other way round.
 */
export const sweepReminders = async (
  now: Date = new Date(),
  { deliver = true, sender }: { deliver?: boolean; sender?: Sender } = {},
) => {
  const result = await retryOnDeadlock(() =>
    withTransaction(async (tx): Promise<ReminderSweepResult | ReturnType<typeof newError>> => {
      const lastRun = await calendarReminderService.lockLastRun(tx);
      if (isError(lastRun)) return lastRun;
      const summary: ReminderSweepResult = {
        groups: 0,
        planned: 0,
        queued: 0,
        pushed: 0,
        requeued: 0,
        failed: 0,
        ids: [],
      };
      // A run that arrives after a later one has nothing left to do.
      if (lastRun && lastRun >= now) return summary;

      const to = new Date(now.getTime() + REMINDER_LOOKAHEAD_MS);
      const groups = await calendarReminderService.reminderInputs({ from: now, to, tx });
      if (isError(groups)) return groups;
      const putAside = await putAsideReminders(tx, now);
      if (isError(putAside)) return putAside;

      for (const group of groups) {
        summary.groups++;
        const members = new Map(group.members.map((m) => [m.userId, m]));
        const items = itemsOf(group, now, to);
        const aside = putAside.filter((r) => readReminderKey(r.key)?.groupId === group.groupId);
        const planned = planReminders({
          items,
          settings: group.members.map((m) => ({
            userId: m.userId,
            remindersOn: true,
            leads: m.leads,
            timeZone: group.recipient.timeZone,
          })),
          overrides: group.overrides,
          assignees: Object.fromEntries(group.todos.map((t) => [t.id, holderIdOf(t)])),
          now,
          lastRun,
        });
        if (!aside.length && !planned.length) continue;
        const held = await calendarReminderService.holdReminderGroup(tx, group.groupId);
        if (isError(held)) return held;
        const sends = planned.filter((send) => held.members.has(send.userId));

        for (const row of aside) {
          const { userId } = readReminderKey(row.key)!;
          const member = held.members.has(userId) ? members.get(userId) : undefined;
          const item = member && putAsideItem(group, items, member.userId, row.key);
          if (!member || !item) continue;
          const unsubscribe = reminderUnsubscribePath(member.userId, group.groupId);
          if (!unsubscribe) return newError({ code: "calendarReminderService:noKey" });
          const send = { item, timeZone: group.recipient.timeZone };
          const requeued = await requeueSkipped(item.kind === "todo" ? "todoDue" : "appointmentReminder", {
            id: row.id,
            because: calendarSettingService.DETAILS_WITHDRAWN,
            // Always generic: its details were withdrawn.
            data: reminderEmailData(send, "generic", unsubscribe, emailWords(member.language)),
            language: member.language,
            tx,
          });
          if (isError(requeued)) {
            if (requeued.code === "notify:enqueue") return requeued;
            summary.failed++;
            logError("reminders: a reminder didn't render", requeued, { recordId: item.source.id });
            continue;
          }
          if (requeued) {
            summary.requeued++;
            summary.ids.push(row.id);
          }
        }

        summary.planned += sends.length;
        const pushers = sends.length
          ? await pushSubscriptionService.withReminderDevices([...members.keys()], tx)
          : new Set<string>();
        if (isError(pushers)) return pushers;

        for (const send of sends) {
          const member = members.get(send.userId);
          if (!member) continue;
          const unsubscribe = reminderUnsubscribePath(send.userId, send.groupId);
          if (!unsubscribe) return newError({ code: "calendarReminderService:noKey" });
          const level = shareLevel({
            memberConsent: held.members.get(send.userId)?.detailsConsent ?? false,
            groupAllowsDetails: held.groupAllowsDetails,
          });
          const queued = await notify(send.item.kind === "todo" ? "todoDue" : "appointmentReminder", {
            to: member.email,
            data: reminderEmailData(send, level, unsubscribe, emailWords(member.language)),
            idempotencyKey: send.key,
            language: member.language,
            expiresAt: send.expiresAt,
            tx,
          });
          if (isError(queued)) {
            // A failed write leaves the transaction unusable: stop, and the next run retries.
            if (queued.code === "notify:enqueue") return queued;
            summary.failed++;
            logError("reminders: a reminder didn't render", queued, { recordId: send.item.source.id });
            continue;
          }
          if (queued.created) {
            summary.queued++;
            summary.ids.push(queued.id);
          }

          if (!pushers.has(send.userId)) continue;
          const words = reminderPushText(send.item, send.timeZone, now, emailWords(member.language));
          const pushed = await notifyPush({
            userId: send.userId,
            name: send.item.kind === "todo" ? "todoDue" : "appointmentReminder",
            ...words,
            path: send.item.appUrl,
            tag: pushTag(send.item.uid),
            idempotencyKey: `${send.key}:push`,
            expiresAt: reminderPushUntil(send.item, send.timeZone, now, send.expiresAt),
            tx,
          });
          if (isError(pushed)) return pushed;
          if (pushed.created) {
            summary.queued++;
            summary.pushed++;
            summary.ids.push(pushed.id);
          }
        }
      }

      const recorded = await calendarReminderService.setLastRun(tx, now);
      return isError(recorded) ? recorded : summary;
    }),
  );
  if (!isError(result) && deliver) deliverSoon(result.ids, { sender });
  return result;
};

// ---------------------------------------------------------------------------
// The unsubscribe link (web only: /api/reminders/unsubscribe/:token)
// ---------------------------------------------------------------------------

/** Text for HTML: the words are plain text. */
const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const page = (words: Words, title: string, body: string, status = 200) =>
  new Response(
    `<!doctype html><html lang="${words.language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${escape(title)} · Caretook</title></head><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:3rem auto;padding:0 1rem;line-height:1.5"><h1 style="font-size:1.25rem">${escape(title)}</h1>${body}</body></html>`,
    { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );

/** A page with a title and one paragraph, from `emails`' `unsubscribe.<which>`. */
const simplePage = (words: Words, which: "notValid" | "failed", status: number) => {
  const t = words.of(emails);
  return page(
    words,
    t(`unsubscribe.${which}.title`),
    `<p>${escape(t(`unsubscribe.${which}.body`))}</p>`,
    status,
  );
};

/**
 * GET shows a button (so a mail scanner opening the link changes nothing);
 * POST turns the member's reminders off in that group, from that button or
 * a mail app's one-click unsubscribe (RFC 8058). No sign-in: the signed
 * token is the proof. Group ids are UUIDs, so nothing here needs escaping.
 * The pages are in the member's saved language, else English; anything
 * but GET, HEAD or POST is a 405 before any database read.
 */
export const handleReminderUnsubscribe = async (request: Request, token: string) => {
  if (!["GET", "HEAD", "POST"].includes(request.method))
    return new Response(null, { status: 405, headers: { allow: "GET, POST" } });
  // A HEAD's body is never read: its page is English, with no database read.
  const language =
    request.method === "HEAD" ? DEFAULT_LANGUAGE : await calendarSettingService.unsubscribeLanguage(token);
  const words = emailWords(language);
  const t = words.of(emails);
  if (request.method !== "POST") {
    if (!calendarSettingService.isUnsubscribeToken(token)) return simplePage(words, "notValid", 404);
    return page(
      words,
      t("unsubscribe.ask.title"),
      `<p>${escape(t("unsubscribe.ask.body"))}</p><form method="post"><button type="submit" style="font:inherit;padding:.5rem 1rem">${escape(t("unsubscribe.ask.button"))}</button></form>`,
    );
  }
  const done = await calendarSettingService.unsubscribeReminders(token);
  if (isError(done)) {
    if (done.code === "calendarSettingService:badUnsubscribe") return simplePage(words, "notValid", 404);
    logError("reminders: unsubscribe failed", done);
    return simplePage(words, "failed", 500);
  }
  const settings = `/app/groups/${done.groupId}/settings/calendar`;
  const body = escape(t("unsubscribe.done.body"))
    .replace("&lt;again&gt;", `<a href="${settings}">`)
    .replace("&lt;/again&gt;", "</a>");
  return page(words, t("unsubscribe.done.title"), `<p>${body}</p>`);
};

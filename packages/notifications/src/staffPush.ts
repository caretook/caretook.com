import type { AppError } from "@caretook/data";
import type { StaffPushKind } from "@caretook/data/domain";
import type { PushResult } from "./webPush";

import { isError, logError, newError, pushSubscriptionService } from "@caretook/data";
import { isDemoEnv } from "@caretook/data/deployedEnvs";
import {
  STAFF_PUSH_KINDS,
  staffPushDue,
  staffPushKinds,
  staffPushMessage,
  staffPushWindow,
} from "@caretook/data/domain";
import { staffCan } from "@caretook/data/schema";
import { pushKeys, sendPush } from "./webPush";

// Tells staff devices of new problem reports and invite requests, a step of
// the calendar cron. It looks for what is new instead of being told by the
// request that made it, so a burst becomes one notification and a failed send
// is tried again by the next run, until the thing is a day old.

export type StaffPushSweepResult = { sent: number; gone: number; failed: number };

/** "403 x2, no answer x1": what the failed sends were answered. Status codes only. */
const answersOf = (failures: readonly { status?: number }[]) => {
  const counts = new Map<string, number>();
  for (const { status } of failures) {
    const answer = status === undefined ? "no answer" : String(status);
    counts.set(answer, (counts.get(answer) ?? 0) + 1);
  }
  return [...counts].map(([answer, count]) => `${answer} x${count}`).join(", ");
};

/**
 * Send each staff device what it is due. Null without the push keys, which
 * means push is off. A send that fails writes nothing, which is what has the
 * next run try it again; it is logged and counted, not an error. A database
 * error is returned, once every send has ended.
 */
export const sweepStaffPush = async ({
  now = new Date(),
  env = process.env,
  send = sendPush,
}: {
  now?: Date;
  env?: NodeJS.ProcessEnv;
  send?: typeof sendPush;
} = {}): Promise<StaffPushSweepResult | null | AppError> => {
  const keys = pushKeys(env);
  if (!keys) return null;
  const devices = await pushSubscriptionService.devicesToTell();
  if (isError(devices)) return devices;

  const at = now.getTime();
  const window = staffPushWindow(at);
  const demo = isDemoEnv(env.APP_ENV);

  const due: { device: (typeof devices)[number]; kind: StaffPushKind }[] = [];
  for (const kind of devices.length > 0 ? staffPushKinds(env.APP_ENV) : []) {
    const newest = await pushSubscriptionService.newestOf(kind, window);
    if (isError(newest)) return newest;
    for (const device of devices) {
      if (!staffCan([device.role], STAFF_PUSH_KINDS[kind].capability)) continue;
      if (staffPushDue({ newest, toldAt: device.toldAt[kind], now: at })) due.push({ device, kind });
    }
  }

  const done = await Promise.all(
    due.map(async ({ device, kind }): Promise<{ answer: PushResult; written: null | AppError }> => {
      const { id, endpoint, p256dh, auth } = device;
      const answer = await send({ endpoint, p256dh, auth }, staffPushMessage(kind, { demo }), { keys });
      if (answer.result === "failed") return { answer, written: null };
      const written =
        answer.result === "sent"
          ? await pushSubscriptionService.markTold(id, kind, window.to)
          : await pushSubscriptionService.drop(id);
      return { answer, written };
    }),
  );

  const failures = done.flatMap(({ answer }) => (answer.result === "failed" ? [answer] : []));
  if (failures.length > 0) {
    logError(
      `staff push: ${failures.length} of ${done.length} sends failed (${answersOf(failures)})`,
      newError({ code: "notify:send" }),
    );
  }
  const unwritten = done.find(({ written }) => written !== null)?.written;
  if (unwritten) return unwritten;
  const countOf = (result: PushResult["result"]) =>
    done.filter(({ answer }) => answer.result === result).length;
  return { sent: countOf("sent"), gone: countOf("gone"), failed: failures.length };
};

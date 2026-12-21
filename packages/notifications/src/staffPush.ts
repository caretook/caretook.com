import type { AppError } from "@caretook/data";
import type { StaffPushKind } from "@caretook/data/domain";
import type { PushFailure, PushResult } from "./webPush";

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
import { pushFailureCause, pushKeys, sendWebPush, webDeviceOf } from "./webPush";

// Tells staff devices of new problem reports and invite requests, a step of
// the calendar cron. It looks for what is new instead of being told by the
// request that made it, so a burst becomes one notification and a failed send
// is tried again by the next run, until the thing is a day old.

export type StaffPushSweepResult = { sent: number; gone: number; failed: number };

/** "403 x2, timeout x1": why the sends failed, by status or reason. */
const causesOf = (failures: readonly PushFailure[]) => {
  const counts = new Map<string, number>();
  for (const failure of failures) {
    const cause = pushFailureCause(failure);
    counts.set(cause, (counts.get(cause) ?? 0) + 1);
  }
  return [...counts].map(([cause, count]) => `${cause} x${count}`).join(", ");
};

/** The devices read at once, and so the most whose sends are out at once. */
const PAGE_SIZE = 100;

/**
 * Send each staff device what it is due, a page of devices at a time. Null
 * without the push keys, which means push is off. A send that fails writes
 * nothing, which is what has the next run try it again; it is logged and
 * counted, not an error. A database error ends the run and is returned, once
 * every send already out has ended; the next run tells the rest.
 */
export const sweepStaffPush = async ({
  now = new Date(),
  env = process.env,
  send = sendWebPush,
  pageSize = PAGE_SIZE,
}: {
  now?: Date;
  env?: NodeJS.ProcessEnv;
  send?: typeof sendWebPush;
  pageSize?: number;
} = {}): Promise<StaffPushSweepResult | null | AppError> => {
  const keys = pushKeys(env);
  if (!keys) return null;

  const at = now.getTime();
  const window = staffPushWindow(at);
  const demo = isDemoEnv(env.APP_ENV);
  const answers: PushResult[] = [];

  /** Goes through the pages, adding each send's answer to `answers`. Null when done. */
  const tellAll = async (): Promise<null | AppError> => {
    // Read once, for the first page with a device.
    let newestOfKinds: { kind: StaffPushKind; newest: string | null }[] | undefined;
    let after: string | null = null;
    for (;;) {
      const devices = await pushSubscriptionService.devicesToTell({ after, limit: pageSize });
      if (isError(devices)) return devices;
      const last = devices.at(-1);
      if (!last) return null;

      if (!newestOfKinds) {
        newestOfKinds = [];
        for (const kind of staffPushKinds(env.APP_ENV)) {
          const newest = await pushSubscriptionService.newestOf(kind, window);
          if (isError(newest)) return newest;
          newestOfKinds.push({ kind, newest });
        }
      }

      const due = newestOfKinds.flatMap(({ kind, newest }) =>
        devices
          .filter(
            ({ role, toldAt }) =>
              staffCan([role], STAFF_PUSH_KINDS[kind].capability) &&
              staffPushDue({ newest, toldAt: toldAt[kind], now: at }),
          )
          .map((device) => ({ device, kind })),
      );
      const written = await Promise.all(
        due.map(async ({ device, kind }): Promise<null | AppError> => {
          const web = webDeviceOf(device);
          if (!web) return null;
          const answer = await send(web, staffPushMessage(kind, { demo }), { keys });
          answers.push(answer);
          if (answer.result === "failed") return null;
          return answer.result === "sent"
            ? pushSubscriptionService.markTold(device.id, kind, window.to)
            : pushSubscriptionService.drop(device.id);
        }),
      );
      const unwritten = written.find((error) => error !== null);
      if (unwritten) return unwritten;

      if (devices.length < pageSize) return null;
      after = last.id;
    }
  };
  const stopped = await tellAll();

  const failures = answers.flatMap((answer) => (answer.result === "failed" ? [answer] : []));
  if (failures.length > 0) {
    logError(
      `staff push: ${failures.length} of ${answers.length} sends failed (${causesOf(failures)})`,
      newError({ code: "notify:send" }),
    );
  }
  if (stopped) return stopped;
  const countOf = (result: PushResult["result"]) =>
    answers.filter((answer) => answer.result === result).length;
  return { sent: countOf("sent"), gone: countOf("gone"), failed: failures.length };
};

import { isError, logError, newError, passkeyRecoveryService } from "@caretook/data";
import { isDemoEnv, isDeployedEnv } from "@caretook/data/deployedEnvs";
import { randomUUID } from "node:crypto";
import { getSupportEmail } from "./config";
import { notify } from "./outbox";
import { NOTICE_NAME_MAX } from "./templates/passkeyChanged";

/** Far longer than a sign-in's request takes: what one under way wrote is there by the next look. */
const NEXT_LOOK_MS = 30_000;
const LATER_LOOKS = 5;

const untilNextLook = () => new Promise<void>((resolve) => setTimeout(resolve, NEXT_LOOK_MS));

/**
 * Take a lost passkey off a staff account
 * (`passkeyRecoveryService.removePasskeys`) and queue its owner's notice, in
 * one transaction. The deployed app's outbox cron sends it, so whoever runs
 * this holds no mail key. The notice names neither who ran it nor the reason.
 * None on the demo, whose sender drops all but its sign-in mail (`DEMO_MAIL_KINDS`).
 *
 * Half a minute later it looks once more (`removeLatePasskeys`, which says
 * what stays open), and again until a look finds nothing. `late` counts what
 * those looks found. One that fails is tried again; five with none that finds
 * nothing are an error that says to run it again.
 */
export const removeStaffPasskeys = async (
  { email, reason }: { email: string; reason: string },
  env: NodeJS.ProcessEnv = process.env,
  wait: () => Promise<void> = untilNextLook,
) => {
  // The email's link, and where it says to write: their defaults are a developer's.
  if (isDeployedEnv(env.APP_ENV)) {
    if (!env.APP_URL?.trim()) return newError({ code: "passkeyRecovery:noAppUrl" });
    if (!env.SUPPORT_EMAIL?.trim()) return newError({ code: "passkeyRecovery:noSupportEmail" });
  }
  const input = { reason, appEnv: env.APP_ENV };
  const first = await passkeyRecoveryService.removePasskeys(
    { ...input, email },
    {
      mail: isDemoEnv(env.APP_ENV)
        ? null
        : (user, tx) =>
            notify("passkeyChanged", {
              to: user.email,
              data: {
                name: user.name?.trim().slice(0, NOTICE_NAME_MAX),
                change: "staffRemoved",
                supportEmail: getSupportEmail(env),
              },
              // One removal, one notice: nothing here to key a repeat on.
              idempotencyKey: `passkeyChanged:${randomUUID()}`,
              tx,
            }),
    },
  );
  if (isError(first)) return first;
  const { userId, ...removed } = first;
  const late = { passkeys: 0, sessions: 0, assistants: 0 };
  for (let look = 0; look < LATER_LOOKS; look += 1) {
    await wait();
    const found = await passkeyRecoveryService.removeLatePasskeys({ ...input, userId });
    if (isError(found)) {
      logError("removePasskeys: a later look failed", found);
      continue;
    }
    if (!found.passkeys && !found.sessions && !found.assistants) return { ...removed, late };
    late.passkeys += found.passkeys;
    late.sessions += found.sessions;
    late.assistants += found.assistants;
  }
  return newError({ code: "passkeyRecovery:notClean" });
};

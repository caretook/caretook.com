import { isError, logError, newError, passkeyRecoveryService } from "@caretook/data";
import { isDemoEnv, isDeployedEnv } from "@caretook/data/deployedEnvs";
import { randomUUID } from "node:crypto";
import { getSupportEmail } from "./config";
import { notify } from "./outbox";
import { NOTICE_NAME_MAX } from "./templates/passkeyChanged";

/** Longer than any request under way takes: what it wrote is there by the second look. */
const SECOND_LOOK_MS = 30_000;

const untilSecondLook = () => new Promise<void>((resolve) => setTimeout(resolve, SECOND_LOOK_MS));

/**
 * Take a lost passkey off a staff account
 * (`passkeyRecoveryService.removePasskeys`) and queue its owner's notice, in
 * one transaction. The deployed app's outbox cron sends it, so whoever runs
 * this holds no mail key. The notice names neither who ran it nor the reason.
 * None on the demo, whose sender drops all but its sign-in mail (`DEMO_MAIL_KINDS`).
 *
 * Half a minute later it looks once more (`removeLatePasskeys`), for what a
 * request under way at the time wrote after it; the counts are both looks'. A
 * failed second look is an error that says to run it again.
 */
export const removeStaffPasskeys = async (
  { email, reason }: { email: string; reason: string },
  env: NodeJS.ProcessEnv = process.env,
  wait: () => Promise<void> = untilSecondLook,
) => {
  // The email's link, and where it says to write: their defaults are a developer's.
  if (isDeployedEnv(env.APP_ENV)) {
    if (!env.APP_URL?.trim()) return newError({ code: "passkeyRecovery:noAppUrl" });
    if (!env.SUPPORT_EMAIL?.trim()) return newError({ code: "passkeyRecovery:noSupportEmail" });
  }
  const input = { email, reason, appEnv: env.APP_ENV };
  const first = await passkeyRecoveryService.removePasskeys(input, {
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
  });
  if (isError(first)) return first;
  await wait();
  const late = await passkeyRecoveryService.removeLatePasskeys(input);
  if (isError(late)) {
    logError("removePasskeys: second look failed", late);
    return newError({ code: "passkeyRecovery:secondLook" });
  }
  return {
    passkeys: first.passkeys + late.passkeys,
    sessions: first.sessions + late.sessions,
    late: late.passkeys + late.sessions,
    mailed: first.mailed,
  };
};

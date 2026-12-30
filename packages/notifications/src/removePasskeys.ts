import { newError, passkeyRecoveryService } from "@caretook/data";
import { isDemoEnv, isDeployedEnv } from "@caretook/data/deployedEnvs";
import { randomUUID } from "node:crypto";
import { getSupportEmail } from "./config";
import { notify } from "./outbox";

/** The longest name the notice takes: a longer one is cut, so it can't block the removal. */
const NAME_MAX = 100;

/**
 * Take a lost passkey off a staff account
 * (`passkeyRecoveryService.removePasskeys`) and queue its owner's notice, in
 * one transaction. The deployed app's outbox cron sends it, so whoever runs
 * this holds no mail key. The notice names neither who ran it nor the reason.
 * None on the demo, whose sender drops all but its sign-in mail (`DEMO_MAIL_KINDS`).
 */
export const removeStaffPasskeys = async (
  { email, reason }: { email: string; reason: string },
  env: NodeJS.ProcessEnv = process.env,
) => {
  // The email's link, and where it says to write: their defaults are a developer's.
  if (isDeployedEnv(env.APP_ENV)) {
    if (!env.APP_URL?.trim()) return newError({ code: "passkeyRecovery:noAppUrl" });
    if (!env.SUPPORT_EMAIL?.trim()) return newError({ code: "passkeyRecovery:noSupportEmail" });
  }
  return passkeyRecoveryService.removePasskeys(
    { email, reason, appEnv: env.APP_ENV },
    {
      mail: isDemoEnv(env.APP_ENV)
        ? null
        : (user, tx) =>
            notify("passkeyChanged", {
              to: user.email,
              data: {
                name: user.name?.trim().slice(0, NAME_MAX),
                change: "staffRemoved",
                supportEmail: getSupportEmail(env),
              },
              // One removal, one notice: nothing here to key a repeat on.
              idempotencyKey: `passkeyChanged:${randomUUID()}`,
              tx,
            }),
    },
  );
};

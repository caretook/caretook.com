import { firstAccountService, isError, newError, withTransaction } from "@caretook/data";
import { isDeployedEnv } from "@caretook/data/deployedEnvs";
import { notify } from "./outbox";

/**
 * Make the first account's access code (`firstAccountService.createCode`) and
 * queue its email to `FIRST_ACCOUNT_EMAIL`, in one transaction: no code without
 * its email. The deployed app's outbox cron sends it, so whoever runs this
 * holds no mail key. Returns only whether an earlier code was replaced: the
 * output can land in a public Action log, so never the code or the address.
 */
export const sendFirstAccountCode = async (env: NodeJS.ProcessEnv = process.env) => {
  const to = env.FIRST_ACCOUNT_EMAIL?.trim();
  if (!to) return newError({ code: "firstAccount:noAddress" });
  // The email's link is built from it; the default is a developer's localhost.
  if (isDeployedEnv(env.APP_ENV) && !env.APP_URL?.trim()) return newError({ code: "firstAccount:noAppUrl" });

  return withTransaction(async (tx) => {
    const made = await firstAccountService.createCode({ appEnv: env.APP_ENV, tx });
    if (isError(made)) return made;
    const queued = await notify("firstAccountCode", {
      to,
      data: { code: made.code },
      idempotencyKey: `firstAccountCode:${made.id}`,
      expiresAt: made.expiresAt,
      tx,
    });
    if (isError(queued)) return queued;
    return { replaced: made.replaced };
  });
};

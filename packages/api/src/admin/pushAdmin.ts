import { logError, newError, pushSubscriptionService } from "@caretook/data";
import { isDemoEnv } from "@caretook/data/deployedEnvs";
import { staffDeviceZSchema, staffPushMessage } from "@caretook/data/domain";
import { pushFailureCause, pushKeys, sendWebPush, webDeviceOf } from "@caretook/notifications";
import { unwrap } from "../errors";
import { staffProcedure } from "../procedures";

// `admin.push.*`: notifications on the staff member's own device
// (`problemReports.handle`: admin and support). Each call reaches the caller's
// own devices alone. No answer holds a device's address or keys.

const endpointZSchema = staffDeviceZSchema.pick({ endpoint: true });

export const pushAdmin = {
  /** The key a browser subscribes with, or null where push isn't set up. */
  setup: staffProcedure("problemReports.handle").handler(() => ({
    publicKey: pushKeys()?.publicKey ?? null,
  })),

  /** Whether notifications are on for the caller's device at `endpoint`; `reminds`: their event reminders use it too. */
  status: staffProcedure("problemReports.handle")
    .input(endpointZSchema)
    .handler(async ({ context, input }) => ({
      on: unwrap(await pushSubscriptionService.find(context, input.endpoint)) !== null,
      reminds: unwrap(await pushSubscriptionService.alsoReminds(context, input.endpoint)),
    })),

  turnOn: staffProcedure("problemReports.handle")
    .input(staffDeviceZSchema)
    .handler(async ({ context, input }) => {
      unwrap(await pushSubscriptionService.turnOn(context, input));
      return { on: true };
    }),

  turnOff: staffProcedure("problemReports.handle")
    .input(endpointZSchema)
    .handler(async ({ context, input }) => {
      unwrap(await pushSubscriptionService.turnOff(context, input.endpoint));
      return {
        on: false,
        reminds: unwrap(await pushSubscriptionService.alsoReminds(context, input.endpoint)),
      };
    }),

  /** Send the test notification; `off` without keys or such a device. A dead device is removed; why a send failed is only logged. */
  test: staffProcedure("problemReports.handle")
    .input(endpointZSchema)
    .handler(async ({ context, input }) => {
      const device = unwrap(await pushSubscriptionService.find(context, input.endpoint));
      const web = device && webDeviceOf(device);
      const keys = pushKeys();
      if (!device || !web || !keys) return { result: "off" as const };
      const message = staffPushMessage("test", { demo: isDemoEnv(process.env.APP_ENV) });
      const answer = await sendWebPush(web, message, { keys });
      if (answer.result === "gone") unwrap(await pushSubscriptionService.drop(device.id));
      if (answer.result === "failed")
        logError(
          `staff push: a test failed (${pushFailureCause(answer)})`,
          newError({ code: "notify:send" }),
        );
      return { result: answer.result };
    }),
};

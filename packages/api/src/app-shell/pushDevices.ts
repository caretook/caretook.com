import { pushSubscriptionService } from "@caretook/data";
import { pushDeviceKeyZSchema, pushDeviceZSchema } from "@caretook/data/domain";
import { pushServices } from "@caretook/notifications";
import { unwrap } from "../errors";
import { authedProcedure } from "../procedures";

// `push.device.*`: event reminders on the caller's own device (a browser,
// an Android phone, an iPhone). Each call reaches the caller's own devices
// alone; a device lasts as long as the sign-in that turned it on. No answer
// holds a device's address, keys or token.

export const pushDevices = {
  /**
   * What this server can push to: the key a browser subscribes with (null where
   * web push isn't set up), and whether it reaches iPhones and Android phones.
   */
  setup: authedProcedure.handler(() => {
    const { web, apns, fcm } = pushServices();
    return { publicKey: web?.publicKey ?? null, apns: apns !== null, fcm: fcm !== null };
  }),

  /** Whether reminders are on for the caller's device at this address or token. */
  status: authedProcedure.input(pushDeviceKeyZSchema).handler(async ({ context, input }) => ({
    on: unwrap(await pushSubscriptionService.reminderStatus(context, input)),
  })),

  turnOn: authedProcedure.input(pushDeviceZSchema).handler(async ({ context, input }) => {
    unwrap(await pushSubscriptionService.register(context, input));
    return { on: true };
  }),

  /**
   * The device saved again without a press (a new token, a sign-in back after a
   * lapse): `on` false once reminders were turned off in this sign-in.
   */
  keep: authedProcedure.input(pushDeviceZSchema).handler(async ({ context, input }) => ({
    on: unwrap(await pushSubscriptionService.keep(context, input)),
  })),

  turnOff: authedProcedure.input(pushDeviceKeyZSchema).handler(async ({ context, input }) => {
    unwrap(await pushSubscriptionService.turnOffReminders(context, input));
    return { on: false };
  }),
};

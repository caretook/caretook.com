import type { ApnsEnvironment, PushDeviceKind } from "@caretook/data/push";
import type { ApnsKey, ApnsTransport } from "./apns";
import type { FcmAccount } from "./fcm";
import type { PushKeys, PushMessage, PushResult } from "../webPush";

import { apnsKey, sendApns } from "./apns";
import { fcmAccount, sendFcm } from "./fcm";
import { pushKeys, sendWebPush } from "../webPush";

// The one way a push leaves: a device row in, a result out, whichever service
// reaches it. Each service is on only when its keys are set; a device whose
// service is off fails with `config` (and stays), so a deploy missing a key
// shows in the job's counts, not as lost devices.

/** A device as the table holds it: a browser's address and keys, or a phone's token. */
export type PushTarget = {
  kind: PushDeviceKind;
  endpoint: string | null;
  p256dh: string | null;
  auth: string | null;
  token: string | null;
  apnsEnvironment: ApnsEnvironment | null;
};

/** The keys for each service, null where it is off. */
export type PushServices = {
  web: PushKeys | null;
  apns: ApnsKey | null;
  fcm: FcmAccount | null;
  /** Tests only: how the services are reached. */
  transports?: {
    webPush?: Parameters<typeof sendWebPush>[2]["send"];
    apns?: ApnsTransport;
    fetch?: Parameters<typeof sendFcm>[2]["send"];
  };
};

/** Every service's keys from env. */
export const pushServices = (env: NodeJS.ProcessEnv = process.env): PushServices => ({
  web: pushKeys(env),
  apns: apnsKey(env),
  fcm: fcmAccount(env),
});

const CONFIG: PushResult = { result: "failed", reason: "config" };

/**
 * Send `message` to `device` through its service, which holds it for a device
 * it can't reach until `expiresAt` (a day at most). Never throws and never logs.
 */
export const sendPushTo = (
  device: PushTarget,
  message: PushMessage,
  services: PushServices,
  { expiresAt }: { expiresAt?: string | null } = {},
): Promise<PushResult> => {
  const via = services.transports ?? {};
  switch (device.kind) {
    case "web": {
      const { endpoint, p256dh, auth } = device;
      if (!services.web || !endpoint || !p256dh || !auth) return Promise.resolve(CONFIG);
      return sendWebPush({ endpoint, p256dh, auth }, message, {
        keys: services.web,
        send: via.webPush,
        expiresAt,
      });
    }
    case "apns": {
      const { token, apnsEnvironment: environment } = device;
      if (!services.apns || !token || !environment) return Promise.resolve(CONFIG);
      return sendApns({ token, environment }, message, {
        key: services.apns,
        transport: via.apns,
        expiresAt,
      });
    }
    case "fcm": {
      if (!services.fcm || !device.token) return Promise.resolve(CONFIG);
      return sendFcm(device.token, message, { account: services.fcm, send: via.fetch, expiresAt });
    }
  }
};

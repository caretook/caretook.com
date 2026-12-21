import { z } from "zod";
import { APNS_ENVIRONMENTS } from "../../constants/push";
import { staffDeviceZSchema } from "./staffPushRules";

export type { ApnsEnvironment, PushDeviceKind } from "../../constants/push";

// The devices a member gets pushes on: a browser (web push), an Android phone
// (Firebase Cloud Messaging) or an iPhone (Apple's push service, straight).
// Pure and client-safe: what a device is as the app sends it, and how one is
// named afterwards. The table is `push_subscription` (staff devices too).

// An APNs device token is hex (32 bytes today, longer allowed); an FCM
// registration token is a long base64url-ish string with colons.
const apnsTokenZ = z.string().regex(/^[0-9a-f]{64,200}$/);
const fcmTokenZ = z.string().regex(/^[A-Za-z0-9_:-]{32,4096}$/);

/** A device as the app registers it. */
export const pushDeviceZSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("web"),
    endpoint: staffDeviceZSchema.shape.endpoint,
    keys: staffDeviceZSchema.shape.keys,
  }),
  z.object({ kind: z.literal("fcm"), token: fcmTokenZ }),
  z.object({ kind: z.literal("apns"), token: apnsTokenZ, environment: z.enum(APNS_ENVIRONMENTS) }),
]);
export type PushDeviceInput = z.infer<typeof pushDeviceZSchema>;

/** Which device a call is about: a browser by its push address, a phone by its token. */
export const pushDeviceKeyZSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("web"), endpoint: staffDeviceZSchema.shape.endpoint }),
  z.object({ kind: z.enum(["fcm", "apns"]), token: z.union([apnsTokenZ, fcmTokenZ]) }),
]);
export type PushDeviceKey = z.infer<typeof pushDeviceKeyZSchema>;

/** The key of a device as registered. */
export const pushDeviceKeyOf = (device: PushDeviceInput): PushDeviceKey =>
  device.kind === "web"
    ? { kind: "web", endpoint: device.endpoint }
    : { kind: device.kind, token: device.token };

import { describe, expect, it } from "vitest";
import { pushDeviceKeyOf, pushDeviceZSchema } from "./pushDeviceRules";

// What a member's device may be. Every token and address is made up.

const APNS = "a1".repeat(32);
const FCM = `fictional:${"Ab_-".repeat(30)}`;

describe("pushDeviceZSchema", () => {
  it("takes a browser, an Android phone and an iPhone with its push host", () => {
    for (const device of [
      {
        kind: "web",
        endpoint: "https://fcm.googleapis.com/fcm/send/fictional",
        keys: { p256dh: "B".repeat(87), auth: "B".repeat(22) },
      },
      { kind: "fcm", token: FCM },
      { kind: "apns", token: APNS, environment: "production" },
    ])
      expect(pushDeviceZSchema.safeParse(device).success, device.kind).toBe(true);
  });

  it("refuses a browser address that isn't a push service's, a token that isn't one, and an iPhone with no host", () => {
    for (const device of [
      {
        kind: "web",
        endpoint: "https://evil.example/x",
        keys: { p256dh: "B".repeat(87), auth: "B".repeat(22) },
      },
      { kind: "apns", token: "zz".repeat(32), environment: "sandbox" },
      { kind: "apns", token: APNS },
      { kind: "fcm", token: "short" },
      { kind: "fcm", token: `${FCM} ` },
    ])
      expect(pushDeviceZSchema.safeParse(device).success, JSON.stringify(device)).toBe(false);
  });

  it("names a device by its address or token", () => {
    expect(pushDeviceKeyOf({ kind: "apns", token: APNS, environment: "sandbox" })).toEqual({
      kind: "apns",
      token: APNS,
    });
  });
});

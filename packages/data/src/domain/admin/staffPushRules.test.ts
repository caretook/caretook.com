import { describe, expect, it } from "vitest";

import {
  STAFF_PUSH_KINDS,
  staffDeviceZSchema,
  staffPushDue,
  staffPushKinds,
  staffPushMessage,
} from "./staffPushRules";

describe("staffPushKinds", () => {
  it("leaves invite requests out on the demo and staging only", () => {
    for (const env of ["production", undefined])
      expect(staffPushKinds(env)).toEqual(["problemReport", "inviteRequest"]);
    for (const env of ["demo", " demo ", "staging"]) expect(staffPushKinds(env)).toEqual(["problemReport"]);
  });
});

describe("staffPushMessage", () => {
  it("says it is the demo there, and nowhere else", () => {
    for (const kind of ["problemReport", "inviteRequest", "test"] as const) {
      expect(staffPushMessage(kind, { demo: true }).body).toMatch(/demo/i);
      expect(JSON.stringify(staffPushMessage(kind, { demo: false }))).not.toMatch(/demo/i);
    }
  });

  it("opens the kind's own page, and a test the notifications page", () => {
    expect(staffPushMessage("inviteRequest", { demo: false }).path).toBe(STAFF_PUSH_KINDS.inviteRequest.path);
    expect(staffPushMessage("test", { demo: false }).path).toBe("/admin/notifications");
  });
});

describe("staffPushDue", () => {
  const now = Date.parse("2026-12-01T12:00:00Z");
  const ago = (seconds: number) => new Date(now - seconds * 1000).toISOString();
  const due = (newestAgo: number | null, toldAgo: number) =>
    staffPushDue({ newest: newestAgo === null ? null : ago(newestAgo), toldAt: ago(toldAgo), now });

  it("waits until the device was last told 10 minutes ago", () => {
    expect(due(60, 600)).toBe(true);
    expect(due(60, 599)).toBe(false);
  });

  it("needs something made since the device was told", () => {
    expect(due(null, 3600)).toBe(false);
    expect(due(3600, 3600)).toBe(false);
    expect(due(3599, 3600)).toBe(true);
  });

  it("waits 10 seconds for a new thing to settle, and gives up on it after a day", () => {
    expect(due(9, 3600)).toBe(false);
    expect(due(10, 3600)).toBe(true);
    expect(due(86_400, 90_000)).toBe(true);
    expect(due(86_401, 90_000)).toBe(false);
  });
});

describe("staffDeviceZSchema", () => {
  const keys = { p256dh: "B".repeat(87), auth: "a".repeat(22) };
  const takes = (endpoint: string) => staffDeviceZSchema.safeParse({ endpoint, keys }).success;

  it("takes an address on each browser's push service", () => {
    for (const endpoint of [
      "https://fcm.googleapis.com/fcm/send/made-up:APA91b_fictional",
      "https://web.push.apple.com/QFictional",
      "https://updates.push.services.mozilla.com/wpush/v2/fictional",
      "https://wns2-by3p.notify.windows.com/w/?token=Fictional%2fToken%3d",
    ])
      expect(takes(endpoint), endpoint).toBe(true);
  });

  it("refuses any other address", () => {
    for (const endpoint of [
      "https://example.com/push",
      "http://web.push.apple.com/Q",
      "https://push.apple.com.example.com/Q",
      "https://web.push.apple.com.example.com/Q",
      "https://evilpush.apple.com/Q",
      "https://notfcm.googleapis.com/Q",
      "https://example.com/?x=.push.apple.com",
      "https://example.com#.push.apple.com",
      "https://web.push.apple.com@example.com/Q",
      "https://user:pw@web.push.apple.com/Q",
      "https://web.push.apple.com:8443/Q",
      "https://web.push.apple.com\\@example.com/Q",
      " https://web.push.apple.com/Q",
      "web.push.apple.com/Q",
      `https://web.push.apple.com/${"Q".repeat(2048)}`,
    ])
      expect(takes(endpoint), endpoint).toBe(false);
  });
});

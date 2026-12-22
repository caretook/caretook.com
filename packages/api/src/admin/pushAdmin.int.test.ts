import type * as Notifications from "@caretook/notifications";

import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createUser } from "../../../data/test/fixtures";
import { clientFor, codeOf } from "../testing";

// admin.push.*: staff only, each on their own devices, and no answer holds a
// device's address or keys. The sender is mocked: nothing reaches a push service.

const sendWebPush = vi.hoisted(() => vi.fn<typeof Notifications.sendWebPush>());
vi.mock("@caretook/notifications", async (original) => ({
  ...(await original<typeof Notifications>()),
  sendWebPush,
}));

const PUBLIC_KEY = "made-up-public-key";
const PRIVATE_KEY = "made-up-private-key";

const newDevice = () => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`,
  keys: { p256dh: "B".repeat(87), auth: "a".repeat(22) },
});

const staffApi = async (role: "admin" | "support") =>
  clientFor((await createUser(`push-${role}`, role)).ctx.authUser).admin.push;

beforeEach(() => {
  sendWebPush.mockReset().mockResolvedValue({ result: "sent" });
  vi.stubEnv("PUSH_VAPID_PUBLIC_KEY", PUBLIC_KEY);
  vi.stubEnv("PUSH_VAPID_PRIVATE_KEY", PRIVATE_KEY);
});

afterEach(() => vi.restoreAllMocks());

describe("admin.push", () => {
  it.each(["support", "admin"] as const)(
    "lets %s turn a device on, test it and turn it off",
    async (role) => {
      const api = await staffApi(role);
      const device = newDevice();
      const { endpoint } = device;

      expect(await api.setup()).toEqual({ publicKey: PUBLIC_KEY });
      const answers = [
        await api.turnOn(device),
        await api.status({ endpoint }),
        await api.test({ endpoint }),
        await api.turnOff({ endpoint }),
        await api.status({ endpoint }),
      ];
      expect(answers).toEqual([
        { on: true },
        { on: true, reminds: false },
        { result: "sent" },
        { on: false, reminds: false },
        { on: false, reminds: false },
      ]);
      expect(sendWebPush).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ endpoint, p256dh: device.keys.p256dh, auth: device.keys.auth }),
        expect.objectContaining({ tag: "test" }),
        { keys: { publicKey: PUBLIC_KEY, privateKey: PRIVATE_KEY } },
      );
    },
  );

  it("refuses a member and a signed-out caller", async () => {
    const member = await createUser("push-member");
    const device = newDevice();
    const { endpoint } = device;
    const api = clientFor(member.ctx.authUser).admin.push;
    for (const call of [
      () => api.setup(),
      () => api.status({ endpoint }),
      () => api.turnOn(device),
      () => api.turnOff({ endpoint }),
      () => api.test({ endpoint }),
    ])
      expect(await codeOf(call())).toBe("FORBIDDEN");
    expect(await codeOf(clientFor(null).admin.push.turnOn(device))).toBe("UNAUTHORIZED");
    expect(sendWebPush).not.toHaveBeenCalled();
  });

  it("keeps another's device out of reach: off, and nothing sent", async () => {
    const owner = await staffApi("support");
    const other = await staffApi("admin");
    const device = newDevice();
    const { endpoint } = device;
    await owner.turnOn(device);

    expect(await other.status({ endpoint })).toEqual({ on: false, reminds: false });
    expect(await other.test({ endpoint })).toEqual({ result: "off" });
    await other.turnOff({ endpoint });
    expect(sendWebPush).not.toHaveBeenCalled();
    expect(await owner.status({ endpoint })).toEqual({ on: true, reminds: false });
  });

  it("drops a gone device, and keeps one that only failed, logging why and answering only that it did", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const api = await staffApi("support");
    const device = newDevice();
    const { endpoint } = device;
    await api.turnOn(device);

    for (const [failure, cause] of [
      [{ result: "failed", status: 403 }, "403"],
      [{ result: "failed", reason: "network" }, "network"],
    ] as const) {
      errors.mockClear();
      sendWebPush.mockResolvedValue(failure);
      expect(await api.test({ endpoint })).toEqual({ result: "failed" });
      expect(errors).toHaveBeenCalledTimes(1);
      const logged = String(errors.mock.calls[0]?.[0]);
      expect(logged).toContain(cause);
      expect(logged).not.toContain(endpoint);
    }
    expect(await api.status({ endpoint })).toEqual({ on: true, reminds: false });

    sendWebPush.mockResolvedValue({ result: "gone" });
    expect(await api.test({ endpoint })).toEqual({ result: "gone" });
    expect(await api.status({ endpoint })).toEqual({ on: false, reminds: false });
  });

  it("is off without keys, sending nothing", async () => {
    const api = await staffApi("admin");
    const device = newDevice();
    await api.turnOn(device);
    vi.stubEnv("PUSH_VAPID_PRIVATE_KEY", "");

    expect(await api.setup()).toEqual({ publicKey: null });
    expect(await api.test({ endpoint: device.endpoint })).toEqual({ result: "off" });
    expect(sendWebPush).not.toHaveBeenCalled();
  });
});

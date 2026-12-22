import { getDb } from "@caretook/data";
import { sessionSchema } from "@caretook/data/schema";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createUser } from "../../../data/test/fixtures";
import { clientFor, codeOf } from "../testing";

// push.device.*: a member's own devices for event reminders, tied to the
// sign-in that turned them on. Every token and address is made up; nothing is sent.

const PUBLIC_KEY = "made-up-public-key";

beforeEach(() => {
  vi.stubEnv("PUSH_VAPID_PUBLIC_KEY", PUBLIC_KEY);
  vi.stubEnv("PUSH_VAPID_PRIVATE_KEY", "made-up-private-key");
});
afterEach(() => vi.unstubAllEnvs());

/** A member signed in for real (a session row), and their API. */
const signedIn = async (name: string) => {
  const person = await createUser(name);
  const sessionId = randomUUID();
  await getDb()
    .insert(sessionSchema)
    .values({
      id: sessionId,
      userId: person.user.id,
      token: `fictional-${sessionId}`,
      expiresAt: new Date("2099-01-01T00:00:00Z"),
    });
  return { sessionId, api: clientFor({ ...person.ctx.authUser, sessionId }).push.device };
};

const iPhone = () => ({
  kind: "apns" as const,
  token: randomUUID().replaceAll("-", "").repeat(2),
  environment: "production" as const,
});

describe("push.device", () => {
  it("turns reminders on for the caller's phone and off again, and never answers with the token", async () => {
    const { api } = await signedIn("push-api-member");
    const phone = iPhone();
    const key = { kind: phone.kind, token: phone.token };
    const answers = [
      await api.turnOn(phone),
      await api.status(key),
      await api.turnOff(key),
      await api.status(key),
    ];
    expect(answers).toEqual([{ on: true }, { on: true }, { on: false }, { on: false }]);
    expect(JSON.stringify(answers)).not.toContain(phone.token);
  });

  it("says which kinds of device the server can reach", async () => {
    const { api } = await signedIn("push-api-setup");
    for (const name of ["APNS_KEY_P8", "APNS_KEY_ID", "APNS_TEAM_ID", "FCM_SERVICE_ACCOUNT"])
      vi.stubEnv(name, "");
    expect(await api.setup()).toEqual({ publicKey: PUBLIC_KEY, apns: false, fcm: false });
    vi.stubEnv("APNS_KEY_P8", Buffer.from("made-up key").toString("base64"));
    vi.stubEnv("APNS_KEY_ID", "KEY1234567");
    expect(await api.setup()).toMatchObject({ apns: false });
    vi.stubEnv("APNS_TEAM_ID", "TEAM123456");
    const account = {
      project_id: "fictional",
      client_email: "push@fictional.example",
      private_key: "made-up",
    };
    vi.stubEnv("FCM_SERVICE_ACCOUNT", Buffer.from(JSON.stringify(account)).toString("base64"));
    vi.stubEnv("PUSH_VAPID_PUBLIC_KEY", "");
    expect(await api.setup()).toEqual({ publicKey: null, apns: true, fcm: true });
  });

  it("shows no one another's device, and refuses a token that isn't one", async () => {
    const first = await signedIn("push-api-first");
    const second = await signedIn("push-api-second");
    const phone = iPhone();
    await first.api.turnOn(phone);
    expect(await second.api.status({ kind: "apns", token: phone.token })).toEqual({ on: false });
    expect(
      await codeOf(first.api.turnOn({ kind: "apns", token: "not-a-token", environment: "sandbox" })),
    ).toBe("BAD_REQUEST");
  });

  it("refuses someone signed out", async () => {
    expect(await codeOf(clientFor(null).push.device.setup())).toBe("UNAUTHORIZED");
  });
});

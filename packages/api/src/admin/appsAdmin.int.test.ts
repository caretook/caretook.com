import { getDb } from "@caretook/data";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createUser } from "../../../data/test/fixtures";
import { enablePasswordSignIn, signInCookies } from "../connectors/testing";
import { clientFor, codeOf, codesOf } from "../testing";
import { appsAdmin } from "./appsAdmin";

// admin.app.* through the router with the real sign-in server: staff sign in
// with a password, and the client changes go through the OAuth plugin as
// them (their session's headers). The secret comes back from create and
// rotateSecret only; admins manage, support reads, members get nothing.

/** A signed-in account of `role` and the router as them, with their session's headers. */
const signedIn = async (label: string, role: "admin" | "support" | "member") => {
  const login = await createUser(label, role);
  await enablePasswordSignIn(login.user.id);
  const requestHeaders = await signInCookies(login.user.email);
  return { ...login, api: clientFor(login.ctx.authUser, undefined, { requestHeaders }) };
};

const harbor = () => ({
  slug: `harbor-notes-${randomUUID().slice(0, 8)}`,
  name: "Harbor Notes",
  homeUrl: "https://harbor.example.com",
  termsUrl: "https://harbor.example.com/terms",
  privacyUrl: "https://harbor.example.com/privacy",
  redirectUris: ["https://harbor.example.com/auth/callback"],
  reason: "Registering a test app",
});

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

describe("admin.app", () => {
  it("returns the secret from create and a second admin's rotate only, never from get or list", async () => {
    const first = await signedIn("apps-admin", "admin");
    const second = await signedIn("apps-admin-2", "admin");

    const created = await first.api.admin.app.create(harbor());
    expect(created.clientSecret).toEqual(expect.any(String));
    const { rows } = await getDb().$client.query<{ n: number }>(
      `select count(*)::int as n from oauth_client where client_id = $1`,
      [created.app.clientId],
    );
    expect(rows[0]?.n).toBe(1);

    const rotated = await second.api.admin.app.rotateSecret({ appId: created.app.id, reason: "Leaked" });
    expect(rotated.clientSecret).toEqual(expect.any(String));
    expect(rotated.clientSecret).not.toBe(created.clientSecret);

    const read = JSON.stringify([
      await first.api.admin.app.get({ appId: created.app.id }),
      await first.api.admin.app.list(),
    ]);
    expect(read).toContain(created.app.id);
    for (const secret of [created.clientSecret, rotated.clientSecret]) expect(read).not.toContain(secret);
  });

  it("creates an app at the terms version given, else 1", async () => {
    const admin = await signedIn("apps-terms", "admin");
    const given = await admin.api.admin.app.create({ ...harbor(), termsVersion: 3 });
    expect((await admin.api.admin.app.get({ appId: given.app.id })).app.termsVersion).toBe(3);
    expect((await admin.api.admin.app.create(harbor())).app.termsVersion).toBe(1);
  });

  it("stores an uploaded logo file's bytes under its type", async () => {
    const admin = await signedIn("apps-logo", "admin");
    const { app } = await admin.api.admin.app.create(harbor());
    const changed = await admin.api.admin.app.setLogo({
      appId: app.id,
      logo: new Blob([PNG], { type: "image/png" }),
      reason: "Their logo",
    });
    expect(changed).toMatchObject({ hasLogo: true, logoType: "image/png" });
  });

  it("lets support list and open apps but refuses it a change", async () => {
    const admin = await signedIn("apps-owner", "admin");
    const support = await signedIn("apps-support", "support");
    const { app } = await admin.api.admin.app.create(harbor());

    expect((await support.api.admin.app.list()).map((a) => a.id)).toContain(app.id);
    expect((await support.api.admin.app.get({ appId: app.id })).app.slug).toBe(app.slug);
    expect(await codesOf(support.api.admin.app.create(harbor()))).toBe("FORBIDDEN:");
    expect(await codesOf(support.api.admin.app.rotateSecret({ appId: app.id, reason: "Trying" }))).toBe(
      "FORBIDDEN:",
    );
  });

  it("refuses a member every procedure", async () => {
    const admin = await signedIn("apps-owner-2", "admin");
    const member = await signedIn("apps-member", "member");
    const { app } = await admin.api.admin.app.create(harbor());
    const appId = app.id;
    const reason = "Trying";
    const api = member.api.admin.app;
    const calls = {
      list: api.list(),
      get: api.get({ appId }),
      create: api.create(harbor()),
      update: api.update({ appId, name: "Renamed", reason }),
      setLogo: api.setLogo({ appId, logo: null, reason }),
      rotateSecret: api.rotateSecret({ appId, reason }),
      disable: api.disable({ appId, reason }),
      enable: api.enable({ appId, reason }),
      setAdmins: api.setAdmins({ appId, emails: [member.user.email], reason }),
    };
    for (const [name, call] of Object.entries(calls))
      expect([name, await codeOf(call)]).toEqual([name, "FORBIDDEN"]);
    expect(Object.keys(calls).sort()).toEqual(Object.keys(appsAdmin).sort());
  });
});

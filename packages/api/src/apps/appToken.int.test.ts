import { appClientIssuer, getAuth, validateAppToken, validateConnectorToken } from "@caretook/auth";
import {
  accountAdminService,
  appCallerService,
  careGroupService,
  connectorGrantService,
  getDb,
  isError,
  OAUTH_SCOPES,
  registeredAppService,
} from "@caretook/data";
import { beforeAll, describe, expect, it } from "vitest";
import { createGroup, ok } from "../../../data/test/fixtures";
import { authRequest, connectAssistant, TEST_REDIRECT_URI } from "../connectors/testing";
import {
  API_RESOURCE,
  API_SCOPES,
  appSignIn,
  refreshAppTokens,
  registerApp,
  signedIn,
  type AppTokens,
  type Person,
  type TestApp,
} from "./testing";

// A registered app's tokens for the API (/api/v1): the code exchange naming
// the API's resource, `appCallerService.verify` on each call, rotating
// refresh tokens, what ends them (signing out ends the access token only;
// a password change or staff's sign-out-all ends both), and what never gets
// in: a token for no resource, an assistant's, a turned-off app's, a
// disabled account's, and linking a client over HTTP.

const verify = (token: string) => appCallerService.verify(token, validateAppToken());

const refused = async (token: string) => {
  const result = await verify(token);
  expect(isError(result) && result.code).toBe("appCallerService:invalidToken");
};

/** The new tokens from a refresh that must work. */
const refreshed = async (app: TestApp, refreshToken: string) => {
  const res = await refreshAppTokens(app, refreshToken);
  expect(res.status).toBe(200);
  return (await res.json()) as AppTokens;
};

const refreshRefused = async (app: TestApp, refreshToken: string) =>
  expect((await refreshAppTokens(app, refreshToken)).status).not.toBe(200);

/** How many links the client has to the API's resource. */
const apiLinks = async (clientId: string) =>
  (
    await getDb().$client.query(
      "select 1 from oauth_client_resource where client_id = $1 and resource_id = $2",
      [clientId, API_RESOURCE],
    )
  ).rowCount;

const sorted = (scope: string) => scope.split(" ").filter(Boolean).sort();

describe("tokens for the API", () => {
  let admin: Person;
  let app: TestApp;

  beforeAll(async () => {
    admin = await signedIn("api-token-admin", "admin");
    app = await registerApp(admin);
  });

  it("gives the app an access and a refresh token for the API, which verify answers", async () => {
    const person = await signedIn("api-token-person");
    const tokens = await appSignIn(app, person);
    expect(tokens.refresh_token).toBeTruthy();
    expect(tokens.id_token).toBeTruthy();
    expect(ok(await verify(tokens.access_token))).toEqual({
      app: { id: app.id, slug: app.slug, name: "Harbor Notes" },
      authUser: { id: person.user.id, roleNames: ["member"], twoFactorEnabled: false },
      scopes: expect.arrayContaining(sorted(API_SCOPES)) as string[],
    });
  });

  it("gives staff, also admins of groups, a plain member's caller", async () => {
    await createGroup(admin);
    const tokens = await appSignIn(app, admin);
    expect(ok(await verify(tokens.access_token)).authUser).toEqual({
      id: admin.user.id,
      roleNames: ["member"],
      twoFactorEnabled: false,
    });
  });

  it("rotates refresh tokens: the new one works, the old one doesn't", async () => {
    const person = await signedIn("api-token-refresh");
    const first = await appSignIn(app, person);
    const second = await refreshed(app, first.refresh_token ?? "");
    expect(ok(await verify(second.access_token)).authUser.id).toBe(person.user.id);
    await refreshRefused(app, first.refresh_token ?? "");
  });

  it("ends the access token when the person signs out, while a refresh still works", async () => {
    const person = await signedIn("api-token-sign-out");
    const tokens = await appSignIn(app, person);
    await getAuth().api.signOut({ headers: person.cookies });
    await refused(tokens.access_token);
    const next = await refreshed(app, tokens.refresh_token ?? "");
    expect(ok(await verify(next.access_token)).authUser.id).toBe(person.user.id);
  });

  it("ends both tokens on a password change", async () => {
    const person = await signedIn("api-token-password");
    const tokens = await appSignIn(app, person);
    const res = await getAuth().api.changePassword({
      headers: person.cookies,
      body: {
        currentPassword: "connectors test passphrase",
        newPassword: "another fictional passphrase",
        revokeOtherSessions: false,
      },
      asResponse: true,
    });
    expect(res.status).toBe(200);
    await refused(tokens.access_token);
    await refreshRefused(app, tokens.refresh_token ?? "");
  });

  it("ends both tokens when staff sign the person out everywhere", async () => {
    const person = await signedIn("api-token-staff-sign-out");
    const tokens = await appSignIn(app, person);
    ok(
      await accountAdminService.revokeAllSessions(admin.ctx, {
        userId: person.user.id,
        reason: "Lost phone",
      }),
    );
    await refused(tokens.access_token);
    await refreshRefused(app, tokens.refresh_token ?? "");
  });

  it("serves no client linking over HTTP, even to staff who manage apps", async () => {
    const path = `/admin/oauth2/resources/${encodeURIComponent(API_RESOURCE)}/clients/${app.clientId}`;
    const res = await authRequest(path, { method: "POST", headers: admin.cookies });
    expect(res.status).toBe(404);
  });

  it("refuses a token for no resource, a turned-off app's and a disabled account's", async () => {
    const person = await signedIn("api-token-refusals");
    await refused((await appSignIn(app, person, { resource: null })).access_token);

    const tokens = await appSignIn(app, person);
    await getDb().$client.query("update registered_app set disabled_at = now() where id = $1", [app.id]);
    try {
      await refused(tokens.access_token);
    } finally {
      await getDb().$client.query("update registered_app set disabled_at = null where id = $1", [app.id]);
    }
    ok(await verify(tokens.access_token));
    await getDb().$client.query(`update "user" set disabled_at = now() where id = $1`, [person.user.id]);
    await refused(tokens.access_token);
  });

  it("keeps apps and assistants apart: neither's token passes the other's check", async () => {
    const person = await signedIn("api-token-apart");
    const { group } = await createGroup(person);
    ok(
      await careGroupService.update(person.ctx, {
        filter: { id: { type: "eq", value: group.id } },
        data: { connectorsEnabled: true },
      }),
    );
    const tokens = await appSignIn(app, person);
    const asConnector = await connectorGrantService.verify(tokens.access_token, validateConnectorToken());
    expect(isError(asConnector) && asConnector.code).toBe("connectorGrantService:invalidToken");

    const assistant = await connectAssistant({ email: person.user.email, groupId: group.id, scope: "read" });
    await refused(assistant.tokens.access_token);
    const forged = await appCallerService.verify("any", () =>
      Promise.resolve({ userId: person.user.id, clientId: assistant.clientId, scopes: [...OAUTH_SCOPES] }),
    );
    expect(isError(forged) && forged.code).toBe("appCallerService:invalidToken");
  });

  it("gives an open registration neither the API's scope nor its resource", async () => {
    const register = (extra: Record<string, unknown>) =>
      authRequest("/oauth2/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          client_name: "Test assistant",
          redirect_uris: [TEST_REDIRECT_URI],
          token_endpoint_auth_method: "none",
          grant_types: ["authorization_code", "refresh_token"],
          response_types: ["code"],
          ...extra,
        }),
      });
    const scoped = await register({ scope: "group:read app_groups offline_access" });
    expect(scoped.status).toBe(201);
    const client = (await scoped.json()) as { client_id: string; scope: string };
    expect(sorted(client.scope)).not.toContain("app_groups");
    expect(await apiLinks(client.client_id)).toBe(0);

    const withResource = await register({ resources: [API_RESOURCE] });
    expect(withResource.status).toBe(400);
  });

  it("brings an app registered with the identity scopes up to date on its next save, without asking its terms again", async () => {
    const older = await registerApp(admin);
    await getDb().$client.query(
      "update oauth_client set scopes = $2, grant_types = $3 where client_id = $1",
      [older.clientId, ["openid", "profile", "email"], ["authorization_code"]],
    );
    await getDb().$client.query(
      "delete from oauth_client_resource where client_id = $1 and resource_id = $2",
      [older.clientId, API_RESOURCE],
    );
    // Someone signed in before, with the identity scopes, and accepted its terms.
    const person = await signedIn("api-token-older");
    await appSignIn(older, person, { scope: "openid profile email", resource: null });

    const save = (name: string) =>
      registeredAppService.update(
        admin.ctx,
        older.id,
        { name, reason: "Renamed" },
        appClientIssuer(getAuth(), admin.cookies),
      );
    ok(await save("Harbor Notes Two"));
    expect(await apiLinks(older.clientId)).toBe(1);

    const tokens = await appSignIn(older, person);
    expect(tokens.refresh_token).toBeTruthy();
    expect(ok(await verify(tokens.access_token)).app.id).toBe(older.id);

    ok(await save("Harbor Notes Three"));
    expect(await apiLinks(older.clientId)).toBe(1);
  });
});

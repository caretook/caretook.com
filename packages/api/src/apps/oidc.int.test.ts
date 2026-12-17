import type { AuthUser } from "@caretook/data";

import {
  appClientIssuer,
  connectorAuthServerMetadata,
  connectorOpenIdConfiguration,
  getAuth,
  getAuthUser,
  validateConnectorToken,
} from "@caretook/auth";
import {
  CONNECTOR_CONSENT_VERSION,
  careGroupService,
  connectorGrantSchema,
  connectorGrantService,
  getDb,
  isError,
  OAUTH_SCOPES,
  registeredAppService,
  SYSTEM_USER,
} from "@caretook/data";
import { createHmac, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { createGroup, createUser, ok } from "../../../data/test/fixtures";
import { submitConnectPage } from "../connectors/connect";
import {
  authorize,
  authRequest,
  callTool,
  connectForm,
  enablePasswordSignIn,
  exchangeCode,
  groupFields,
  mcpHandler,
  pkce,
  redirectOf,
  signInCookies,
  TEST_ORIGIN,
  TEST_REDIRECT_URI,
} from "../connectors/testing";

// Sign in with Caretook (OpenID Connect) for a registered app, in process
// against the app's Better Auth instance: the app's authorize, the person's
// consent (through the plugin itself; the page that gives it is the web
// app's), the code exchange with the app's secret, its ID token and
// userinfo, discovery, and what stays shut: assistants off the identity
// scopes, an app's token off /mcp, and no code before a second factor.

const APP_REDIRECT = "https://harbor.example.com:8443/auth/callback";
const IDENTITY_SCOPES = ["openid", "profile", "email"];

/** Set one column of an account directly (test setup only). */
const setUser = (userId: string, column: "name" | "image" | "two_factor_enabled", value: string | boolean) =>
  getDb().$client.query(`update "user" set ${column} = $2 where id = $1`, [userId, value]);

/** An account that signs in with a password (the fixtures'); its cookies once signed in. */
const signedIn = async (label: string, role: "admin" | "member" = "member") => {
  const login = await createUser(label, role);
  await enablePasswordSignIn(login.user.id);
  return { ...login, cookies: await signInCookies(login.user.email) };
};

/** A registered app, made by `admin` as staff do: its client id and its secret. */
const registerApp = async (admin: Awaited<ReturnType<typeof signedIn>>) => {
  const created = ok(
    await registeredAppService.create(
      admin.ctx,
      {
        slug: `harbor-notes-${randomUUID().slice(0, 8)}`,
        name: "Harbor Notes",
        homeUrl: "https://harbor.example.com",
        termsUrl: "https://harbor.example.com/terms",
        privacyUrl: "https://harbor.example.com/privacy",
        redirectUris: [APP_REDIRECT],
        reason: "Registering a test app",
      },
      appClientIssuer(getAuth(), admin.cookies),
    ),
  );
  return { clientId: created.app.clientId, secret: created.clientSecret };
};

type App = Awaited<ReturnType<typeof registerApp>>;

const basic = (app: App) => `Basic ${Buffer.from(`${app.clientId}:${app.secret}`).toString("base64")}`;

/** The app sends the browser to authorize: where the plugin sends it next. */
const appAuthorize = async (
  app: App,
  cookies: Headers | undefined,
  challenge: string,
  { scope = IDENTITY_SCOPES.join(" "), redirectUri = APP_REDIRECT } = {},
) => {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: app.clientId,
    redirect_uri: redirectUri,
    scope,
    state: "st",
    nonce: "n-0S6",
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  return redirectOf(await authRequest(`/oauth2/authorize?${params}`, { headers: cookies ?? {} }));
};

type AppTokens = { access_token: string; id_token: string; scope: string };

/** The whole sign-in for `cookies`' account: authorize, consent, the code exchange. The app's tokens. */
const signInToApp = async (app: App, cookies: Headers, scope?: string) => {
  const { verifier, challenge } = pkce();
  const consentPage = await appAuthorize(app, cookies, challenge, scope ? { scope } : {});
  const consent = await getAuth().api.oauth2Consent({
    body: { accept: true, oauth_query: consentPage.search.slice(1) },
    headers: cookies,
  });
  const code = new URL(consent.url).searchParams.get("code");
  if (!code) throw new Error(`no code: ${consent.url}`);
  const res = await authRequest("/oauth2/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", authorization: basic(app) },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: APP_REDIRECT,
      code_verifier: verifier,
    }).toString(),
  });
  if (res.status !== 200) throw new Error(`token failed: ${res.status} ${await res.text()}`);
  return (await res.json()) as AppTokens;
};

/** An HS256 JWT's header and claims, after checking its signature with `secret` (throws if it fails). */
const verifiedHs256 = (jwt: string, secret: string) => {
  const [header = "", payload = "", signature = ""] = jwt.split(".");
  const expected = createHmac("sha256", secret).update(`${header}.${payload}`).digest("base64url");
  if (signature !== expected) throw new Error("ID token signature doesn't match the app's secret");
  const decode = (part: string) =>
    JSON.parse(Buffer.from(part, "base64url").toString()) as Record<string, unknown>;
  return { header: decode(header), claims: decode(payload) };
};

const userinfo = async (accessToken: string) => {
  const res = await authRequest("/oauth2/userinfo", { headers: { authorization: `Bearer ${accessToken}` } });
  expect(res.status).toBe(200);
  return (await res.json()) as Record<string, unknown>;
};

/** An assistant's open registration asking for `scope` (none: the field left out). */
const registerAssistant = async (scope?: string) => {
  const res = await authRequest("/oauth2/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_name: "Test assistant",
      redirect_uris: [TEST_REDIRECT_URI],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      ...(scope === undefined ? {} : { scope }),
    }),
  });
  expect(res.status).toBe(201);
  return (await res.json()) as { client_id: string; scope: string };
};

const sorted = (scope: string) => scope.split(" ").filter(Boolean).sort();

const discovery = async () => {
  const res = await authRequest("/.well-known/openid-configuration");
  expect(res.status).toBe(200);
  return (await res.json()) as {
    scopes_supported: string[];
    id_token_signing_alg_values_supported: string[];
  };
};

describe("OpenID Connect for registered apps", () => {
  let admin: Awaited<ReturnType<typeof signedIn>>;
  let app: App;

  beforeAll(async () => {
    admin = await signedIn("oidc-admin", "admin");
    app = await registerApp(admin);
  });

  it("gives the app an ID token signed with its secret, and userinfo the same claims", async () => {
    const person = await signedIn("oidc-person");
    await setUser(person.user.id, "name", "Rowan Example");
    const tokens = await signInToApp(app, person.cookies);

    const { header, claims } = verifiedHs256(tokens.id_token, app.secret);
    expect(header.alg).toBe("HS256");
    const identity = {
      sub: person.user.id,
      name: "Rowan Example",
      email: person.user.email,
      email_verified: true,
    };
    expect(claims).toMatchObject({ ...identity, aud: app.clientId, nonce: "n-0S6" });
    expect(claims).not.toHaveProperty("picture");

    const info = await userinfo(tokens.access_token);
    expect(info).toMatchObject(identity);
    expect(info).not.toHaveProperty("picture");
  });

  it("puts name, email and email_verified in the ID token even when the app asks for openid alone", async () => {
    const person = await signedIn("oidc-openid-only");
    const tokens = await signInToApp(app, person.cookies, "openid");
    expect(verifiedHs256(tokens.id_token, app.secret).claims).toMatchObject({
      sub: person.user.id,
      name: "oidc-openid-only",
      email: person.user.email,
      email_verified: true,
    });
  });

  it("matches the app's redirect address exactly, port included", async () => {
    const person = await signedIn("oidc-redirect");
    for (const redirectUri of [
      "https://harbor.example.com/auth/callback",
      "https://harbor.example.com:8444/auth/callback",
    ]) {
      const params = new URLSearchParams({
        response_type: "code",
        client_id: app.clientId,
        redirect_uri: redirectUri,
        scope: IDENTITY_SCOPES.join(" "),
        state: "st",
        code_challenge: pkce().challenge,
        code_challenge_method: "S256",
      });
      const res = await authRequest(`/oauth2/authorize?${params}`, { headers: person.cookies });
      const location = res.headers.get("location") ?? "";
      expect([redirectUri, location.includes("/connect") || location.startsWith(redirectUri)]).toEqual([
        redirectUri,
        false,
      ]);
    }
    const { challenge } = pkce();
    expect((await appAuthorize(app, person.cookies, challenge)).pathname).toBe("/connect");
  });

  it("names the picture only for an account that has one", async () => {
    const person = await signedIn("oidc-picture");
    const picture = "https://images.example.com/rowan.png";
    await setUser(person.user.id, "image", picture);
    const tokens = await signInToApp(app, person.cookies);
    expect(verifiedHs256(tokens.id_token, app.secret).claims.picture).toBe(picture);
    expect((await userinfo(tokens.access_token)).picture).toBe(picture);
  });

  it("serves every discovery document advertising only the connector scopes and no logout endpoint", async () => {
    const documents = [
      await discovery(),
      await (
        await connectorOpenIdConfiguration(new Request(`${TEST_ORIGIN}/.well-known/openid-configuration`))
      ).json(),
      await (await authRequest("/.well-known/oauth-authorization-server")).json(),
      await (
        await connectorAuthServerMetadata(
          new Request(`${TEST_ORIGIN}/.well-known/oauth-authorization-server`),
        )
      ).json(),
    ] as Record<string, unknown>[];
    for (const document of documents) {
      expect(document).toMatchObject({
        scopes_supported: [...OAUTH_SCOPES],
        id_token_signing_alg_values_supported: ["HS256"],
      });
      expect(document).not.toHaveProperty("end_session_endpoint");
    }
  });

  it("registers an assistant with the connector scopes only, whatever it names", async () => {
    expect(sorted((await registerAssistant()).scope)).toEqual([...OAUTH_SCOPES].sort());
    expect(sorted((await registerAssistant("openid profile email")).scope)).toEqual([...OAUTH_SCOPES].sort());
  });

  it("connects an assistant that registered naming every advertised scope, and its /mcp call works", async () => {
    const owner = await createUser("oidc-assistant-owner");
    await enablePasswordSignIn(owner.user.id);
    const { group } = await createGroup(owner);
    ok(
      await careGroupService.update(owner.ctx, {
        filter: { id: { type: "eq", value: group.id } },
        data: { connectorsEnabled: true },
      }),
    );

    const advertised = (await discovery()).scopes_supported.join(" ");
    const client = await registerAssistant(advertised);
    expect(sorted(client.scope)).toEqual([...OAUTH_SCOPES].sort());

    const { verifier, challenge } = pkce();
    const cookies = await signInCookies(owner.user.email);
    const page = await authorize(client.client_id, { challenge, cookies, scope: advertised });
    expect(page.pathname).toBe("/connect");
    const outcome = await submitConnectPage({
      authUser: (await getAuthUser(cookies)) as AuthUser,
      search: page.search.slice(1),
      headers: cookies,
      form: connectForm({
        ...groupFields([{ groupId: group.id, scope: "readWrite" }]),
        consent: "on",
        intent: "connect",
      }),
    });
    if (isError(outcome) || !("redirect" in outcome)) throw new Error(JSON.stringify(outcome));
    const code = new URL(outcome.redirect).searchParams.get("code") ?? "";
    const res = await exchangeCode(client.client_id, code, verifier);
    expect(res.status).toBe(200);
    const tokens = (await res.json()) as { access_token: string; id_token?: string };
    expect(tokens.id_token).toBeUndefined();
    const info = await authRequest("/oauth2/userinfo", {
      headers: { authorization: `Bearer ${tokens.access_token}` },
    });
    expect(info.status).not.toBe(200);

    const result = await callTool(mcpHandler(), tokens.access_token, "list_groups");
    expect(result.isError).toBeFalsy();
    expect(JSON.stringify(result.structuredContent)).toContain(group.id);
  });

  it("refuses an app's access token at the connector check, even with group scopes and a grant", async () => {
    const owner = await signedIn("oidc-not-a-connector");
    const tokens = await signInToApp(app, owner.cookies);
    const real = await connectorGrantService.verify(tokens.access_token, validateConnectorToken());
    expect(isError(real) && real.code).toBe("connectorGrantService:invalidToken");

    // Were an app's client ever to hold group scopes and a grant, it still wouldn't pass.
    const { group } = await createGroup(owner);
    ok(
      await careGroupService.update(owner.ctx, {
        filter: { id: { type: "eq", value: group.id } },
        data: { connectorsEnabled: true },
      }),
    );
    await getDb().insert(connectorGrantSchema).values({
      userId: owner.user.id,
      groupId: group.id,
      oauthClientId: app.clientId,
      clientName: "Harbor Notes",
      redirectHost: "harbor.example.com",
      scope: "readWrite",
      consentVersion: CONNECTOR_CONSENT_VERSION,
      consentedAt: "2026-01-01T00:00:00.000Z",
      createdBy: SYSTEM_USER.id,
      updatedBy: SYSTEM_USER.id,
    });
    const forged = await connectorGrantService.verify("any", () =>
      Promise.resolve({
        userId: owner.user.id,
        clientId: app.clientId,
        scopes: [...OAUTH_SCOPES],
      }),
    );
    expect(isError(forged) && forged.code).toBe("connectorGrantService:invalidToken");
  });

  it("gives an account with two-factor no code before its second step", async () => {
    const person = await createUser("oidc-two-factor");
    await enablePasswordSignIn(person.user.id);
    await setUser(person.user.id, "two_factor_enabled", true);

    // Signed in with the password only: the challenge's cookie, no session.
    const challenged = await signInCookies(person.user.email);

    const { challenge } = pkce();
    const next = await appAuthorize(app, challenged, challenge);
    expect(next.pathname).toBe("/connect");
    expect(next.searchParams.get("code")).toBeNull();
    await expect(
      getAuth().api.oauth2Consent({
        body: { accept: true, oauth_query: next.search.slice(1) },
        headers: challenged,
      }),
    ).rejects.toMatchObject({ status: "UNAUTHORIZED" });
  });
});

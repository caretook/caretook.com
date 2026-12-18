import { accountSchema, getDb, isError, oauthAccessTokenSchema, oauthClientSchema } from "@caretook/data";
import { APIError, isAPIError } from "better-auth/api";
import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createUser } from "../../data/test/fixtures";
import { APP_CLIENT_REFERENCE, appClientIssuer, getAuth } from ".";

// A registered app's OAuth client, made and changed through the OAuth
// plugin as a staff member: the plugin keeps the secret, only staff who may
// manage apps get through, and none of it is reachable over HTTP. The app
// record around it is registeredAppService's (packages/data).

const PASSWORD = "harbor notes test passphrase";
const ORIGIN = process.env.BETTER_AUTH_URL ?? "http://localhost:5173";
const REDIRECT = "https://harbor.example.com/auth/callback";

const authUrl = (path: string) => `${ORIGIN}/api/auth${path}`;

/** An account that signs in with a password; the cookie header its browser then sends. */
const signedIn = async (label: string, role: "admin" | "member" = "member") => {
  const login = await createUser(label, role);
  await getDb().$client.query(`update "user" set email_verified = true where id = $1`, [login.user.id]);
  await getDb()
    .insert(accountSchema)
    .values({
      userId: login.user.id,
      providerId: "credential",
      accountId: login.user.id,
      password: await hashPassword(PASSWORD),
    });
  const res = await getAuth().api.signInEmail({
    body: { email: login.user.email, password: PASSWORD },
    asResponse: true,
  });
  if (res.status !== 200) throw new Error(`sign-in failed: ${res.status}`);
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return { ...login, headers: new Headers({ cookie }) };
};

const clientRow = async (clientId: string) => {
  const [row] = await getDb()
    .select()
    .from(oauthClientSchema)
    .where(eq(oauthClientSchema.clientId, clientId));
  if (!row) throw new Error("no client row");
  return row;
};

const codeOf = (value: unknown) => (isError(value) ? value.code : "ok");

const issued = async (headers: Headers) => {
  const client = await appClientIssuer(getAuth(), headers).issue({
    name: "Harbor Notes",
    homeUrl: "https://harbor.example.com",
    redirectUris: [REDIRECT],
  });
  if (isError(client)) throw new Error(`issue refused: ${client.code}`);
  return client;
};

const basic = (clientId: string, secret: string) =>
  `Basic ${Buffer.from(`${clientId}:${secret}`).toString("base64")}`;

const form = (path: string, fields: Record<string, string>, authorization: string) =>
  getAuth().handler(
    new Request(authUrl(path), {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", authorization },
      body: new URLSearchParams(fields).toString(),
    }),
  );

/** Sign the member in to the app: authorize with PKCE, consent, exchange the code. The access token. */
const signInToApp = async (clientId: string, secret: string, member: { headers: Headers }) => {
  const verifier = randomBytes(32).toString("base64url");
  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT,
    scope: "openid profile email",
    state: "st",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  });
  const res = await getAuth().handler(
    new Request(authUrl(`/oauth2/authorize?${params}`), { headers: member.headers }),
  );
  const location = res.headers.get("location") ?? ((await res.json()) as { url?: string }).url;
  if (!location) throw new Error(`no consent redirect: ${res.status}`);
  const consentPage = new URL(location, ORIGIN);
  const consent = await getAuth().api.oauth2Consent({
    body: { accept: true, oauth_query: consentPage.search.slice(1) },
    headers: member.headers,
  });
  const code = new URL(consent.url).searchParams.get("code");
  if (!code) throw new Error(`no code: ${consent.url}`);
  const token = await form(
    "/oauth2/token",
    { grant_type: "authorization_code", code, redirect_uri: REDIRECT, code_verifier: verifier },
    basic(clientId, secret),
  );
  if (token.status !== 200) throw new Error(`token failed: ${token.status} ${await token.text()}`);
  return ((await token.json()) as { access_token: string }).access_token;
};

/** Whether the plugin's introspection, asked by the app itself, says `token` is live. */
const isActive = async (clientId: string, secret: string, token: string) => {
  const res = await form("/oauth2/introspect", { token }, basic(clientId, secret));
  return res.status === 200 && ((await res.json()) as { active?: boolean }).active === true;
};

describe("appClientIssuer", () => {
  let admin: Awaited<ReturnType<typeof signedIn>>;
  let secondAdmin: Awaited<ReturnType<typeof signedIn>>;
  let member: Awaited<ReturnType<typeof signedIn>>;

  beforeAll(async () => {
    [admin, secondAdmin, member] = await Promise.all([
      signedIn("app-issuer-admin", "admin"),
      signedIn("app-issuer-admin-2", "admin"),
      signedIn("app-issuer-member"),
    ]);
  });

  it("issues a confidential client with the identity and API scopes and refresh tokens, its secret stored the plugin's way", async () => {
    const client = await issued(admin.headers);
    expect(client.clientSecret.length).toBeGreaterThan(0);
    const row = await clientRow(client.clientId);
    expect(row).toMatchObject({
      tokenEndpointAuthMethod: "client_secret_basic",
      grantTypes: ["authorization_code", "refresh_token"],
      responseTypes: ["code"],
      requirePKCE: true,
      referenceId: APP_CLIENT_REFERENCE,
      userId: null,
      redirectUris: [REDIRECT],
    });
    expect(row.skipConsent).not.toBe(true);
    expect([...(row.scopes ?? [])].sort()).toEqual([
      "app_groups",
      "email",
      "offline_access",
      "openid",
      "profile",
    ]);
    expect(row.clientSecret).toBeTruthy();
    expect(row.clientSecret).not.toBe(client.clientSecret);
  });

  it("lets a second admin rotate the secret: a new one, stored anew", async () => {
    const client = await issued(admin.headers);
    const before = (await clientRow(client.clientId)).clientSecret;
    const rotated = await appClientIssuer(getAuth(), secondAdmin.headers).rotate(client.clientId);
    if (isError(rotated)) throw new Error(`rotate refused: ${rotated.code}`);
    expect(rotated.clientSecret).not.toBe(client.clientSecret);
    expect((await clientRow(client.clientId)).clientSecret).not.toBe(before);
  });

  it("turns the client off and ends its tokens, which stay dead when it comes back on", async () => {
    const client = await issued(admin.headers);
    const token = await signInToApp(client.clientId, client.clientSecret, member);
    expect(await isActive(client.clientId, client.clientSecret, token)).toBe(true);

    const issuer = appClientIssuer(getAuth(), admin.headers);
    expect(codeOf(await issuer.setDisabled(client.clientId, true))).toBe("ok");
    expect((await clientRow(client.clientId)).disabled).toBe(true);
    const tokens = await getDb()
      .select({ revoked: oauthAccessTokenSchema.revoked })
      .from(oauthAccessTokenSchema)
      .where(eq(oauthAccessTokenSchema.clientId, client.clientId));
    expect(tokens.length).toBeGreaterThan(0);
    expect(tokens.every((t) => t.revoked !== null)).toBe(true);

    expect(codeOf(await issuer.setDisabled(client.clientId, false))).toBe("ok");
    expect((await clientRow(client.clientId)).disabled).toBe(false);
    expect(await isActive(client.clientId, client.clientSecret, token)).toBe(false);
  });

  it("changes the name, home address and redirect addresses, and refuses an http redirect", async () => {
    const client = await issued(admin.headers);
    const issuer = appClientIssuer(getAuth(), admin.headers);
    const next = ["https://harbor.example.com/a", "https://app.harbor.example.com/b"];
    expect(codeOf(await issuer.update(client.clientId, { redirectUris: next }))).toBe("ok");
    expect((await clientRow(client.clientId)).redirectUris).toEqual(next);
    const moved = { name: "Harbor Log", homeUrl: "https://log.harbor.example.com" };
    expect(codeOf(await issuer.update(client.clientId, moved))).toBe("ok");
    expect(await clientRow(client.clientId)).toMatchObject({
      name: moved.name,
      uri: moved.homeUrl,
      redirectUris: next,
    });

    expect(
      codeOf(await issuer.update(client.clientId, { redirectUris: ["http://harbor.example.com/a"] })),
    ).toBe("registeredAppService:insecureRedirect");
    expect((await clientRow(client.clientId)).redirectUris).toEqual(next);
    const refused = await issuer.issue({
      name: "Harbor Notes",
      homeUrl: "https://harbor.example.com",
      redirectUris: ["http://harbor.example.com/cb"],
    });
    expect(codeOf(refused)).toBe("registeredAppService:insecureRedirect");
  });

  it("leaves no client behind when linking it to the API fails, and returns that refusal", async () => {
    const auth = getAuth();
    const failingLink = {
      ...auth,
      api: {
        ...auth.api,
        adminLinkClientResource: () => Promise.reject(new APIError("BAD_REQUEST", { message: "link down" })),
      },
    } as typeof auth;
    const name = `Unlinked ${randomUUID()}`;
    const result = await appClientIssuer(failingLink, admin.headers).issue({
      name,
      homeUrl: "https://harbor.example.com",
      redirectUris: [REDIRECT],
    });
    expect(codeOf(result)).toBe("registeredAppService:clientRefused");
    expect(isError(result) && isAPIError(result.cause) && result.cause.message).toBe("link down");
    expect(await getDb().select().from(oauthClientSchema).where(eq(oauthClientSchema.name, name))).toEqual(
      [],
    );
  });

  it("still returns the link's refusal when taking the client back fails too", async () => {
    const auth = getAuth();
    const failing = {
      ...auth,
      api: {
        ...auth.api,
        adminLinkClientResource: () => Promise.reject(new APIError("BAD_REQUEST", { message: "link down" })),
        deleteOAuthClient: () => Promise.reject(new Error("database gone")),
      },
    } as typeof auth;
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const result = await appClientIssuer(failing, admin.headers).issue({
        name: `Unlinked ${randomUUID()}`,
        homeUrl: "https://harbor.example.com",
        redirectUris: [REDIRECT],
      });
      expect(isError(result) && isAPIError(result.cause) && result.cause.message).toBe("link down");
      expect(logged).toHaveBeenCalledTimes(1);
    } finally {
      logged.mockRestore();
    }
  });

  it("refuses a member's session every change", async () => {
    const client = await issued(admin.headers);
    const issuer = appClientIssuer(getAuth(), member.headers);
    const name = `Not an app ${randomUUID()}`;
    expect(
      codeOf(await issuer.issue({ name, homeUrl: "https://x.example.com", redirectUris: [REDIRECT] })),
    ).toBe("registeredAppService:clientRefused");
    // The plugin's refusal stays the cause, for the logs.
    const rotated = await issuer.rotate(client.clientId);
    expect(codeOf(rotated)).toBe("registeredAppService:clientRefused");
    expect(isError(rotated) && isAPIError(rotated.cause)).toBe(true);
    expect(await getDb().select().from(oauthClientSchema).where(eq(oauthClientSchema.name, name))).toEqual(
      [],
    );
    expect(codeOf(await issuer.setDisabled(client.clientId, true))).toBe(
      "registeredAppService:clientRefused",
    );
    expect((await clientRow(client.clientId)).disabled).not.toBe(true);
  });

  it("serves none of the client endpoints over HTTP, even to an admin", async () => {
    const client = await issued(admin.headers);
    for (const [path, body] of [
      ["/admin/oauth2/create-client", { client_name: "x", redirect_uris: [REDIRECT] }],
      ["/oauth2/create-client", { client_name: "x", redirect_uris: [REDIRECT] }],
      ["/oauth2/client/rotate-secret", { client_id: client.clientId }],
      ["/admin/oauth2/update-client", { client_id: client.clientId, update: { disabled: true } }],
      ["/oauth2/update-client", { client_id: client.clientId, update: { client_name: "x" } }],
      ["/oauth2/delete-client", { client_id: client.clientId }],
    ] as const) {
      const headers = new Headers(admin.headers);
      headers.set("content-type", "application/json");
      headers.set("origin", ORIGIN);
      const res = await getAuth().handler(
        new Request(authUrl(path), { method: "POST", headers, body: JSON.stringify(body) }),
      );
      expect([path, res.status]).toEqual([path, 404]);
    }
  });

  it("refuses an admin's cookie on dynamic registration: no app client made over HTTP", async () => {
    const name = `Registered by cookie ${randomUUID()}`;
    const headers = new Headers(admin.headers);
    headers.set("content-type", "application/json");
    headers.set("origin", ORIGIN);
    const res = await getAuth().handler(
      new Request(authUrl("/oauth2/register"), {
        method: "POST",
        headers,
        body: JSON.stringify({
          client_name: name,
          redirect_uris: [REDIRECT],
          token_endpoint_auth_method: "none",
          grant_types: ["authorization_code", "refresh_token"],
          response_types: ["code"],
        }),
      }),
    );
    expect(res.status).toBe(401);
    expect(await getDb().select().from(oauthClientSchema).where(eq(oauthClientSchema.name, name))).toEqual(
      [],
    );
  });
});

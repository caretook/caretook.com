import type { AuthUser } from "@caretook/data";

import { appClientIssuer, getAuth, getAuthConfig, getAuthUser } from "@caretook/auth";
import { careGroupService, getDb, legalAcceptanceService, registeredAppService } from "@caretook/data";
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { createGroup, createUser, ok } from "../../../data/test/fixtures";
import { appContinuePath, loadConnectPage, submitConnectPage } from "./connect";
import {
  authorize,
  authRequest,
  connectForm,
  enablePasswordSignIn,
  groupFields,
  pkce,
  redirectOf,
  registerClient,
  signInCookies,
} from "./testing";

// No sync and no assistant before Caretook's terms: an account made through
// an app's invite gets no PowerSync token and no /connect consent until it
// agrees to them, while a registered app's own sign-in goes on as before.

const APP_REDIRECT = "https://harbor.example.com/auth/callback";

const sql = (text: string, params: unknown[]) => getDb().$client.query(text, params);

/** PowerSync's token endpoint, as the device asks for it. */
const syncToken = (cookies: Headers) =>
  getAuth().handler(new Request(`${getAuthConfig().baseURL}/api/auth/token`, { headers: cookies }));

/** A signed-in person in a group whose owner turned Assistants on. */
const signedIn = async (label: string, role: "admin" | "member" = "member") => {
  const login = await createUser(label, role);
  await enablePasswordSignIn(login.user.id);
  const { group } = await createGroup(login);
  ok(
    await careGroupService.update(login.ctx, {
      filter: { id: { type: "eq", value: group.id } },
      data: { connectorsEnabled: true },
    }),
  );
  const cookies = await signInCookies(login.user.email);
  return { ...login, group, cookies, authUser: (await getAuthUser(cookies)) as AuthUser };
};

type Person = Awaited<ReturnType<typeof signedIn>>;

/** An acceptance of the app's terms: made as the account was made (`atSignUp`), or by signing in to it. */
const acceptApp = (person: Person, appId: string, atSignUp: boolean) =>
  sql(
    "INSERT INTO registered_app_acceptance (user_id, app_id, terms_version, at_sign_up) VALUES ($1, $2, 1, $3)",
    [person.user.id, appId, atSignUp],
  );

/** An assistant's authorize request for `person`, at /connect: its signed query (without "?"). */
const assistantRequest = async (person: Person) => {
  const client = await registerClient();
  const page = await authorize(client.client_id, { challenge: pkce().challenge, cookies: person.cookies });
  return page.search.slice(1);
};

const grantsOf = async (userId: string) =>
  (await sql("SELECT id FROM connector_grant WHERE user_id = $1", [userId])).rows as unknown[];

/** Connect with the person's group ticked, read only. */
const connect = (person: Person, search: string) =>
  submitConnectPage({
    authUser: person.authUser,
    search,
    headers: person.cookies,
    form: connectForm({ ...groupFields([{ groupId: person.group.id, scope: "read" }]), consent: "on" }),
  });

describe("Caretook's terms owed", () => {
  let admin: Person;
  let app: { id: string; slug: string; clientId: string; secret: string };

  beforeAll(async () => {
    admin = await signedIn("terms-owed-staff", "admin");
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
    app = { ...created.app, secret: created.clientSecret };
  });

  it("refuses a sync token and an assistant until they're agreed to, then gives both", async () => {
    const person = await signedIn("terms-owed-sync");
    await acceptApp(person, app.id, true);

    const refused = await syncToken(person.cookies);
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: "legal:required" });

    const search = await assistantRequest(person);
    expect(ok(await loadConnectPage(person.authUser, search))).toEqual({ state: "terms" });
    expect(ok(await connect(person, search))).toEqual({ refused: "termsOwed" });
    expect(await grantsOf(person.user.id)).toEqual([]);

    expect(ok(await legalAcceptanceService.acceptOwed(person.user.id))).toBe(true);
    expect((await syncToken(person.cookies)).status).toBe(200);
    expect(ok(await loadConnectPage(person.authUser, search))).toMatchObject({ state: "consent" });
    expect(ok(await connect(person, search))).toHaveProperty("redirect");
    expect(await grantsOf(person.user.id)).toHaveLength(1);
  });

  it("still answers a disabled account with no session, not the terms", async () => {
    const person = await signedIn("terms-owed-disabled");
    await acceptApp(person, app.id, true);
    await sql(`update "user" set disabled_at = now() where id = $1`, [person.user.id]);
    expect((await syncToken(person.cookies)).status).toBe(401);
  });

  it("asks nothing of a member, nor of an older account that signed in to an app", async () => {
    const member = await signedIn("terms-owed-none");
    const older = await signedIn("terms-owed-app-sign-in");
    await acceptApp(older, app.id, false);
    for (const person of [member, older]) {
      expect((await syncToken(person.cookies)).status).toBe(200);
      const search = await assistantRequest(person);
      expect(ok(await loadConnectPage(person.authUser, search))).toMatchObject({ state: "consent" });
    }
  });

  it("lets a registered app sign in someone who owes them, ID token and all", async () => {
    const person = await signedIn("terms-owed-app");
    await acceptApp(person, app.id, true);
    const { verifier, challenge } = pkce();
    const params = new URLSearchParams({
      response_type: "code",
      client_id: app.clientId,
      redirect_uri: APP_REDIRECT,
      scope: "openid profile email",
      state: "st",
      code_challenge: challenge,
      code_challenge_method: "S256",
    });
    const at = await redirectOf(
      await authRequest(`/oauth2/authorize?${params}`, { headers: person.cookies }),
    );
    const search = at.search.slice(1);
    expect(ok(await loadConnectPage(person.authUser, search))).toEqual({
      state: "redirect",
      to: appContinuePath(app.slug, search),
    });

    const consent = await getAuth().api.oauth2Consent({
      body: { accept: true, oauth_query: search },
      headers: person.cookies,
    });
    const code = new URL(consent.url).searchParams.get("code") ?? "";
    const res = await authRequest("/oauth2/token", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        authorization: `Basic ${Buffer.from(`${app.clientId}:${app.secret}`).toString("base64")}`,
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: APP_REDIRECT,
        code_verifier: verifier,
      }).toString(),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toHaveProperty("id_token");
  });
});

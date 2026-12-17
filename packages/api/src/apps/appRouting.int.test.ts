import type { AuthUser } from "@caretook/data";

import { appClientIssuer, getAuth, getAuthUser } from "@caretook/auth";
import { registeredAppService } from "@caretook/data";
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { createUser, ok } from "../../../data/test/fixtures";
import { appSignInUrl, loadConnectPage } from "../connectors/connect";
import {
  authorize,
  authRequest,
  enablePasswordSignIn,
  pkce,
  redirectOf,
  registerClient,
  signInCookies,
  TEST_ORIGIN,
} from "../connectors/testing";

// Where /connect sends a registered app's authorize request: never the
// connectors' consent page, but the app's continue page with the same
// signed query (through sign-in when signed out); a turned-off app's is
// refused. An assistant's request still gets the consent page.

const APP_REDIRECT = "https://harbor.example.com/auth/callback";

const signedIn = async (label: string, role: "admin" | "member" = "member") => {
  const login = await createUser(label, role);
  await enablePasswordSignIn(login.user.id);
  const cookies = await signInCookies(login.user.email);
  return { ...login, cookies, authUser: (await getAuthUser(cookies)) as AuthUser };
};

type Person = Awaited<ReturnType<typeof signedIn>>;

const registerApp = async (admin: Person) =>
  ok(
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
  ).app;

/** The app's authorize request: the plugin's signed query for /connect (without "?"). */
const appAuthorize = async (clientId: string, cookies?: Headers) => {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: APP_REDIRECT,
    scope: "openid profile email",
    state: "st",
    code_challenge: pkce().challenge,
    code_challenge_method: "S256",
  });
  const next = await redirectOf(await authRequest(`/oauth2/authorize?${params}`, { headers: cookies ?? {} }));
  expect(next.pathname).toBe("/connect");
  return next.search.slice(1);
};

describe("a registered app's request at /connect", () => {
  let admin: Person;
  let person: Person;

  beforeAll(async () => {
    admin = await signedIn("routing-admin", "admin");
    person = await signedIn("routing-person");
  });

  it("sends someone signed out to sign in, then to the app's continue page with the same signed query", async () => {
    const app = await registerApp(admin);
    const search = await appAuthorize(app.clientId);
    const to = new URL(ok(await appSignInUrl(search)) ?? "", TEST_ORIGIN);
    expect(to.pathname).toBe("/sign-in");
    expect(to.searchParams.get("redirectTo")).toBe(`/accounts/${app.slug}/continue?${search}`);
  });

  it("sends someone signed in straight to the app's continue page", async () => {
    const app = await registerApp(admin);
    const search = await appAuthorize(app.clientId, person.cookies);
    expect(ok(await loadConnectPage(person.authUser, search))).toEqual({
      state: "redirect",
      to: `/accounts/${app.slug}/continue?${search}`,
    });
  });

  it("refuses a turned-off app's request, signed in or out", async () => {
    const app = await registerApp(admin);
    const search = await appAuthorize(app.clientId, person.cookies);
    ok(
      await registeredAppService.disable(
        admin.ctx,
        app.id,
        { reason: "Turning a test app off" },
        appClientIssuer(getAuth(), admin.cookies),
      ),
    );
    expect(ok(await loadConnectPage(person.authUser, search))).toEqual({ state: "invalid" });
    expect(ok(await appSignInUrl(search))).toBeNull();
  });

  it("leaves an assistant's request to the consent page and the plain sign-in", async () => {
    const client = await registerClient();
    const page = await authorize(client.client_id, { challenge: pkce().challenge, cookies: person.cookies });
    const search = page.search.slice(1);
    expect(ok(await loadConnectPage(person.authUser, search))).toMatchObject({
      state: "consent",
      client: { name: "Test Claude" },
    });
    expect(ok(await appSignInUrl(search))).toBeNull();
  });
});

// Test-only (integration tests): a registered app, made as staff make one,
// and a person's tokens for it, in process against the app's Better Auth
// instance: the app's authorize, the continue step (the app's terms and the
// consent), and the code exchange with the app's secret. Never imported by
// app code.
import type { AuthUser } from "@caretook/data";

import { appClientIssuer, getAuth, getAuthUser } from "@caretook/auth";
import { isError, registeredAppService } from "@caretook/data";
import { randomUUID } from "node:crypto";
import { createUser, ok } from "../../../data/test/fixtures";
import {
  authRequest,
  connectForm,
  enablePasswordSignIn,
  pkce,
  redirectOf,
  signInCookies,
  TEST_ORIGIN,
} from "../connectors/testing";
import { loadAppContinue, submitAppContinue } from "./appContinue";

export const APP_REDIRECT = "https://harbor.example.com/auth/callback";
/** What an app asks for to call the API: identity, the API's scope and refresh tokens. */
export const API_SCOPES = "openid profile email app_groups offline_access";
/** The API's resource, as apps name it. */
export const API_RESOURCE = `${TEST_ORIGIN}/api/v1`;

/** An account that signs in with a password: its cookies and its AuthUser. */
export const signedIn = async (label: string, role: "admin" | "member" = "member") => {
  const login = await createUser(label, role);
  await enablePasswordSignIn(login.user.id);
  const cookies = await signInCookies(login.user.email);
  return { ...login, cookies, authUser: (await getAuthUser(cookies)) as AuthUser };
};

export type Person = Awaited<ReturnType<typeof signedIn>>;

/** A registered app ("Harbor Notes"), made by `admin` as staff do: the app, and its client's secret. */
export const registerApp = async (admin: Person) => {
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
  return { ...created.app, secret: created.clientSecret };
};

export type TestApp = Awaited<ReturnType<typeof registerApp>>;

/** The app's client authentication (client_secret_basic). */
export const basicAuth = (app: TestApp) =>
  `Basic ${Buffer.from(`${app.clientId}:${app.secret}`).toString("base64")}`;

/** A form POST to the token endpoint as the app's server makes it. */
export const tokenRequest = (app: TestApp, fields: Record<string, string>) =>
  authRequest("/oauth2/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", authorization: basicAuth(app) },
    body: new URLSearchParams(fields).toString(),
  });

export type AppTokens = {
  access_token: string;
  refresh_token?: string;
  id_token?: string;
  scope: string;
  expires_in: number;
};

/**
 * `person`'s sign-in to the app, as its page drives it: authorize asking for
 * `scope` and `resource` (null: none), the continue step (the app's terms
 * accepted when they're owed), and the code exchange. The app's tokens.
 */
export const appSignIn = async (
  app: TestApp,
  person: Person,
  { scope = API_SCOPES, resource = API_RESOURCE }: { scope?: string; resource?: string | null } = {},
) => {
  const { verifier, challenge } = pkce();
  const params = new URLSearchParams({
    response_type: "code",
    client_id: app.clientId,
    redirect_uri: APP_REDIRECT,
    scope,
    state: "st",
    code_challenge: challenge,
    code_challenge_method: "S256",
    ...(resource ? { resource } : {}),
  });
  const next = await redirectOf(
    await authRequest(`/oauth2/authorize?${params}`, { headers: person.cookies }),
  );
  let to = next;
  if (next.pathname === "/connect") {
    const search = next.search.slice(1);
    const page = await loadAppContinue({
      authUser: person.authUser,
      slug: app.slug,
      search,
      headers: person.cookies,
    });
    if (isError(page) || page.state === "invalid")
      throw new Error(`continue failed: ${JSON.stringify(page)}`);
    if (page.state === "redirect") to = new URL(page.to, TEST_ORIGIN);
    else {
      const outcome = await submitAppContinue({
        authUser: person.authUser,
        slug: app.slug,
        search,
        headers: person.cookies,
        form: connectForm({ forUser: person.user.id, accept: "on", intent: "continue" }),
      });
      if (isError(outcome) || !("redirect" in outcome))
        throw new Error(`continue failed: ${JSON.stringify(outcome)}`);
      to = new URL(outcome.redirect);
    }
  }
  const code = to.searchParams.get("code");
  if (!code) throw new Error(`no code: ${to.toString()}`);
  const res = await tokenRequest(app, {
    grant_type: "authorization_code",
    code,
    redirect_uri: APP_REDIRECT,
    code_verifier: verifier,
    ...(resource ? { resource } : {}),
  });
  if (res.status !== 200) throw new Error(`token failed: ${res.status} ${await res.text()}`);
  return (await res.json()) as AppTokens;
};

/** The app trading `refreshToken` for new tokens (the response: a used or ended one is refused). */
export const refreshAppTokens = (app: TestApp, refreshToken: string) =>
  tokenRequest(app, { grant_type: "refresh_token", refresh_token: refreshToken, resource: API_RESOURCE });

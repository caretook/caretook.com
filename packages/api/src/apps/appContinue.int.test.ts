import type { AuthUser } from "@caretook/data";

import { appClientIssuer, getAuth, getAuthUser } from "@caretook/auth";
import { getDb, registeredAppService } from "@caretook/data";
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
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
import { appContinuePath } from "../connectors/connect";
import { loadAppContinue, submitAppContinue } from "./appContinue";

// The consent step of a registered app's sign-in, as its page drives it: the
// app's current terms accepted goes straight on with a code; otherwise the
// terms are asked, and Continue records them and the consent. Raising the
// version asks again; Cancel answers access denied; a bad signature, another
// app's slug or a turned-off app is refused; nothing reaches a care group.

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

type App = Awaited<ReturnType<typeof registerApp>>;

/** The app's authorize request for `person`: the plugin's signed query (without "?"). */
const appAuthorize = async (app: App, person: Person) => {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: app.clientId,
    redirect_uri: APP_REDIRECT,
    scope: "openid profile email",
    state: "st",
    code_challenge: pkce().challenge,
    code_challenge_method: "S256",
  });
  const next = await redirectOf(
    await authRequest(`/oauth2/authorize?${params}`, { headers: person.cookies }),
  );
  expect(next.pathname).toBe("/connect");
  return next.search.slice(1);
};

const load = (app: App, person: Person | null, search: string) =>
  loadAppContinue({
    authUser: person?.authUser ?? null,
    slug: app.slug,
    search,
    headers: person?.cookies ?? new Headers(),
  });

const submit = (app: App, person: Person, search: string, fields: Record<string, string>) =>
  submitAppContinue({
    authUser: person.authUser,
    slug: app.slug,
    search,
    headers: person.cookies,
    form: connectForm(fields),
  });

const continueAs = (person: Person) => ({ forUser: person.user.id, accept: "on", intent: "continue" });

let discovery: { issuer: string; authorization_response_iss_parameter_supported?: boolean };

/**
 * A redirect back to the app: its address, with its state unchanged and the
 * issuer when discovery says it's sent; its parameters (a code, or the error).
 */
const toApp = (url: string) => {
  const to = new URL(url);
  expect(`${to.origin}${to.pathname}`).toBe(APP_REDIRECT);
  expect(to.searchParams.get("state")).toBe("st");
  if (discovery.authorization_response_iss_parameter_supported)
    expect(to.searchParams.get("iss")).toBe(discovery.issuer);
  return to.searchParams;
};

/** The terms versions `person` accepted for `app`, lowest first. */
const acceptances = async (person: Person, app: App) =>
  (
    await getDb().$client.query<{ terms_version: number }>(
      "select terms_version from registered_app_acceptance where user_id = $1 and app_id = $2 order by terms_version",
      [person.user.id, app.id],
    )
  ).rows.map((r) => r.terms_version);

/** How many connector grants `person` has. */
const grantCount = async (person: Person) =>
  (
    await getDb().$client.query<{ n: string }>(
      "select count(*) as n from connector_grant where user_id = $1",
      [person.user.id],
    )
  ).rows[0]?.n;

describe("an app's continue page", () => {
  let admin: Person;

  beforeAll(async () => {
    admin = await signedIn("continue-admin", "admin");
    discovery = (await (await authRequest("/.well-known/openid-configuration")).json()) as typeof discovery;
  });

  it("goes straight on to the app with a code for someone with its current terms", async () => {
    const app = await registerApp(admin);
    const person = await signedIn("continue-current");
    ok(await registeredAppService.acceptTerms(person.user.id, app.id));
    const page = ok(await load(app, person, await appAuthorize(app, person)));
    expect(page.state).toBe("redirect");
    if (page.state !== "redirect") return;
    expect(toApp(page.to).get("code")).toBeTruthy();
  });

  it("asks the terms of someone without them, and Continue records them and gives a code; a raised version asks again", async () => {
    const app = await registerApp(admin);
    const person = await signedIn("continue-new");
    const search = await appAuthorize(app, person);
    expect(ok(await load(app, person, search))).toEqual({
      state: "terms",
      userId: person.user.id,
      app: {
        slug: app.slug,
        name: "Harbor Notes",
        hasLogo: false,
        termsUrl: "https://harbor.example.com/terms",
        privacyUrl: "https://harbor.example.com/privacy",
      },
    });

    // Unticked: nothing recorded.
    expect(ok(await submit(app, person, search, { ...continueAs(person), accept: "" }))).toEqual({
      error: "notTicked",
    });
    expect(await acceptances(person, app)).toEqual([]);

    const outcome = ok(await submit(app, person, search, continueAs(person)));
    if (!("redirect" in outcome)) throw new Error(`no redirect: ${JSON.stringify(outcome)}`);
    expect(toApp(outcome.redirect).get("code")).toBeTruthy();
    expect(await acceptances(person, app)).toEqual([1]);
    // Identity only: no group was reached.
    expect(await grantCount(person)).toBe("0");

    ok(
      await registeredAppService.update(
        admin.ctx,
        app.id,
        { termsVersion: 2, reason: "New terms for the test app" },
        appClientIssuer(getAuth(), admin.cookies),
      ),
    );
    const again = await appAuthorize(app, person);
    expect(ok(await load(app, person, again))).toMatchObject({ state: "terms" });
    ok(await submit(app, person, again, continueAs(person)));
    expect(await acceptances(person, app)).toEqual([1, 2]);
  });

  it("answers the app access denied on Cancel and records nothing", async () => {
    const app = await registerApp(admin);
    const person = await signedIn("continue-cancel");
    const outcome = ok(await submit(app, person, await appAuthorize(app, person), { intent: "cancel" }));
    if (!("redirect" in outcome)) throw new Error(`no redirect: ${JSON.stringify(outcome)}`);
    const params = toApp(outcome.redirect);
    expect(params.get("error")).toBe("access_denied");
    expect(params.get("code")).toBeNull();
    expect(await acceptances(person, app)).toEqual([]);
  });

  it("refuses Continue under another account than the page was shown to", async () => {
    const app = await registerApp(admin);
    const person = await signedIn("continue-shown");
    const other = await signedIn("continue-other");
    const search = await appAuthorize(app, person);
    expect(ok(await submit(app, other, search, continueAs(person)))).toEqual({ error: "otherUser" });
    expect(await acceptances(other, app)).toEqual([]);
  });

  it("sends someone signed out to the app's sign-in, back to this page", async () => {
    const app = await registerApp(admin);
    const person = await signedIn("continue-signed-out");
    const search = await appAuthorize(app, person);
    const page = ok(await load(app, null, search));
    if (page.state !== "redirect") throw new Error(`no redirect: ${JSON.stringify(page)}`);
    const to = new URL(page.to, TEST_ORIGIN);
    expect(to.pathname).toBe("/sign-in");
    expect(to.searchParams.get("redirectTo")).toBe(appContinuePath(app.slug, search));
  });

  it("refuses a bad signature, another app's slug and a turned-off app", async () => {
    const app = await registerApp(admin);
    const other = await registerApp(admin);
    const person = await signedIn("continue-refused");
    const search = await appAuthorize(app, person);
    const tampered = search.replace("state=st", "state=xx");
    expect(ok(await load(app, person, tampered))).toEqual({ state: "invalid" });
    expect(ok(await submit(app, person, tampered, continueAs(person)))).toEqual({ error: "invalid" });
    expect(ok(await load(other, person, search))).toEqual({ state: "invalid" });

    ok(
      await registeredAppService.disable(
        admin.ctx,
        app.id,
        { reason: "Turning a test app off" },
        appClientIssuer(getAuth(), admin.cookies),
      ),
    );
    expect(ok(await load(app, person, search))).toEqual({ state: "invalid" });
    expect(ok(await submit(app, person, search, continueAs(person)))).toEqual({ error: "invalid" });
    expect(await acceptances(person, app)).toEqual([]);
  });
});

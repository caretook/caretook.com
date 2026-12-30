// Sign-in can't be submitted twice (B-1): the button stays disabled, showing
// "Signing in…", from submit until /app renders. Then the security headers on
// a document, /rpc, /api/auth and a prerendered marketing page. A wrong
// password re-enabling the button is a component test (routes/sign-in.browser.test.tsx).
//
// The redirect to /app is held on its session check: every /api/auth/get-session
// request after the submit waits until the spec releases it, so /app's
// middleware can't finish and the page stays on /sign-in, "loading", for as
// long as the assertions take (B-161: holding /api/auth/token for a fixed 4 s
// let a slow first sync give up and render /app's "Syncing your care groups…"
// first, at load 88).
import {
  BASE,
  PASSWORD,
  addVirtualAuthenticator,
  continueToPassword,
  expect,
  passwordSubmit,
  signInWithPasskey,
  test,
} from "./fixtures.mjs";

const submitButton = passwordSubmit;

/** The sign-in emails the dev mailbox holds for `address`, newest first. */
const signInMails = async (address) => {
  const res = await fetch(`${BASE}/dev/mail.json?to=${encodeURIComponent(address)}`);
  if (!res.ok) throw new Error(`/dev/mail.json answered ${res.status}: is this the dev server?`);
  return (await res.json()).messages.filter((mail) => mail.name === "signInEmail");
};

async function fillSignIn(page, password) {
  await page.goto("/sign-in");
  await continueToPassword(page, "member@example.com");
  await page.locator('input[name="password"]').fill(password);
}

test(
  "one sign-in request on a double click; the button stays busy until /app renders",
  { tag: "@smoke" },
  async ({ device }) => {
    const { page, errors } = await device("member");
    await fillSignIn(page, PASSWORD);

    const signInRequests = [];
    let signInStatus;
    page.on("request", (r) => {
      if (r.url().includes("/api/auth/sign-in/email")) signInRequests.push(r.url());
    });
    page.on("response", (r) => {
      if (r.url().includes("/api/auth/sign-in/email")) signInStatus = r.status();
    });
    // From the submit on, hold every session check (the redirect's middleware)
    // until released below.
    let held = 0;
    let release;
    const released = new Promise((r) => (release = r));
    await page.route("**/api/auth/get-session*", async (route) => {
      held++;
      await released;
      await route.continue().catch(() => {});
    });

    const button = submitButton(page);
    await button.click();
    await test.step("the button shows Signing in… while submitting", async () => {
      await expect(button).toBeDisabled({ timeout: 5000 });
      await expect(button).toHaveText("Signing in…");
    });

    await test.step("the sign-in succeeded and /app is loading", async () => {
      await expect.poll(() => signInStatus, { timeout: 30_000 }).toBeDefined();
      // A failed sign-in (the server's database timing out, say) rightly
      // re-enables the form, so the rest would be meaningless: stop with a reason.
      expect(signInStatus, "sign-in/email's status: is the stack healthy?").toBe(200);
      await expect
        .poll(() => held, { message: "the redirect's session check is held", timeout: 30_000 })
        .toBeGreaterThan(0);
    });

    await test.step("during the redirect the button is disabled and shows Signing in…", async () => {
      expect(new URL(page.url()).pathname).toBe("/sign-in");
      await expect(button).toBeDisabled();
      await expect(button).toHaveText("Signing in…");
    });

    await test.step("the button is still disabled after a second click and an Enter", async () => {
      await button.click({ force: true });
      await page.locator('input[name="password"]').press("Enter");
      // A disabled submit button blocks both, so there's nothing to wait for:
      // "exactly one sign-in/email request" below is the proof.
      await expect(button).toBeDisabled();
      expect(new URL(page.url()).pathname).toBe("/sign-in");
    });

    release();
    await test.step("/app renders after the sign-in", async () => {
      await page.waitForURL((url) => url.pathname.startsWith("/app"), { timeout: 20_000 });
      await expect(page.locator('input[name="email"]')).toHaveCount(0, { timeout: 20_000 });
    });

    // A second request would have gone at the click or the Enter, long before /app rendered.
    await test.step("exactly one sign-in/email request", () => {
      expect(signInRequests).toHaveLength(1);
    });
    await test.step("no console errors (success case)", () => {
      expect(errors).toEqual([]);
    });
  },
);

// A passkey (B-3115): added in Account settings on a virtual authenticator,
// then, signed out, the email box's passkey (its autofill, which the virtual
// authenticator answers unasked, or its button) signs in with no address, no
// password and no email. From then on that account's password alone is
// refused; the emailed code still signs in, and the page after it asks for the passkey.
test("a passkey added in Account settings signs in from the email box; then its password alone doesn't, and the emailed code's sign-in is asked for it", async ({
  device,
}) => {
  const EMAIL = "groupadmin@example.com";
  const { page, errors } = await device("passkey");
  const verified = [];
  page.on("response", (r) => {
    if (new URL(r.url()).pathname === "/api/auth/passkey/verify-authentication") verified.push(r.status());
  });
  const sent = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (path === "/api/auth/sign-in/email" || path === "/api/auth/sign-in/magic-link") sent.push(path);
  });
  const authenticator = await signInWithPasskey(page, EMAIL);
  await test.step("the passkey signed in, with no password or email after the sign-out", async () => {
    expect(verified).toEqual([200]);
    // The one password sign-in is the fixture's, before the passkey was added.
    expect(sent).toEqual(["/api/auth/sign-in/email"]);
    await expect(page.locator('input[name="email"]')).toHaveCount(0, { timeout: 20_000 });
  });

  // On another device, with no passkey of its own: the email box would sign in by itself here.
  const { page: other, errors: otherErrors } = await device("no passkey yet");
  await test.step("the right password is refused, naming the other ways in", async () => {
    await other.goto("/sign-in");
    await continueToPassword(other, EMAIL);
    await other.locator('input[name="password"]').fill(PASSWORD);
    const answer = other.waitForResponse((r) => new URL(r.url()).pathname === "/api/auth/sign-in/email");
    await passwordSubmit(other).click();
    expect((await answer).status()).toBe(401);
    await expect(other.getByRole("alert")).toBeVisible({ timeout: 15_000 });
    await expect(other.getByRole("status").filter({ hasText: "passkey" })).toBeVisible();
  });
  await test.step("the emailed code signs in, and the page asks for the passkey", async () => {
    const before = await signInMails(EMAIL);
    await other.getByRole("button", { name: "Email me a sign-in link" }).click();
    let mails = [];
    await expect
      .poll(async () => (mails = await signInMails(EMAIL)).length, { timeout: 15_000, intervals: [300] })
      .toBeGreaterThan(before.length);
    await other.locator('input[name="code"]').fill(mails[0].text.match(/\b(\d{6})\b/)[1]);
    await other.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(other.locator('[data-passkey-offer="ask"]')).toBeVisible({ timeout: 20_000 });
  });
  await test.step("the passkey, brought to this device, lands on /app", async () => {
    const { credentials } = await authenticator.cdp.send("WebAuthn.getCredentials", {
      authenticatorId: authenticator.authenticatorId,
    });
    const here = await addVirtualAuthenticator(other);
    await here.cdp.send("WebAuthn.addCredential", {
      authenticatorId: here.authenticatorId,
      credential: credentials[0],
    });
    await other.locator('form[data-passkey-offer] button[type="submit"]').click();
    await other.waitForURL((url) => url.pathname.startsWith("/app"), { timeout: 45_000 });
  });
  expect(errors).toEqual([]);
  // The refused password is the browser's own log line.
  expect(otherErrors.filter((line) => !/401/.test(line))).toEqual([]);
});

// The reader's language, with no choice made here before: the server reads
// Accept-Language and the page the browser's list. The document's body isn't
// asserted: the route is client-only, so the server sends only root's loading fallback.
test("sign-in is Spanish for a Spanish browser; choosing English sticks", async ({ device }) => {
  const { page, context, errors } = await device("spanish", {
    locale: "es-MX",
    extraHTTPHeaders: { "accept-language": "es" },
  });
  const heading = page.getByRole("heading", { level: 1 });
  const languageCookie = async () => (await context.cookies()).find((c) => c.name === "caretook:lang")?.value;

  await test.step("the server's document is Spanish, with no cookie", async () => {
    expect(await languageCookie()).toBeUndefined();
    const html = await (await page.request.get(`${BASE}/sign-in`)).text();
    expect(html).toMatch(/<html[^>]* lang="es"/);
    expect(html).toContain("<title>Iniciar sesión · Caretook</title>");
  });

  await test.step("so is the hydrated page", async () => {
    await page.goto("/sign-in");
    await expect(heading).toHaveText("Inicia sesión en Caretook");
    await expect(page.locator("html")).toHaveAttribute("lang", "es");
    await expect(page.locator('button[name="intent"][value="continue"]')).toHaveText("Continuar");
    await expect(page).toHaveTitle("Iniciar sesión · Caretook");
    // Seeing it in Spanish isn't choosing it.
    expect(await languageCookie()).toBeUndefined();
  });

  await test.step("choosing English sets the cookie and survives a reload", async () => {
    await page.getByRole("radio", { name: "English", exact: true }).check();
    await expect(heading).toHaveText("Sign in to Caretook");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    expect(await languageCookie()).toBe("en");
    const html = await (await page.reload()).text();
    expect(html).toMatch(/<html[^>]* lang="en"/);
    await expect(heading).toHaveText("Sign in to Caretook");
    await expect(page).toHaveTitle("Sign in · Caretook");
  });

  expect(errors).toEqual([]);
});

// Security headers: a document, /rpc, /api/auth and a prerendered marketing
// page (served as a file, with the host's set).
test.describe("security headers", () => {
  const headersOf = async (request, path, method = "GET") => {
    const r = await request.fetch(`${BASE}${path}`, { method, maxRedirects: 0, failOnStatusCode: false });
    return r.headers();
  };
  const common = (h) => {
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["referrer-policy"]).toBe("no-referrer");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["permissions-policy"] ?? "").toMatch(/camera=\(\)/);
    expect(h["content-security-policy"] ?? "").toMatch(/frame-ancestors 'none'/);
  };

  test("a document carries the headers, with a nonce in its policy, and each gets its own", async ({
    device,
  }) => {
    const { page } = await device("headers");
    const doc = await headersOf(page.request, "/sign-in");
    common(doc);
    const csp = doc["content-security-policy"];
    expect(csp).toMatch(/script-src 'self' 'sha256-[^']+' 'nonce-[^']+'/);
    expect(csp).toMatch(/default-src 'self'/);
    const again = await headersOf(page.request, "/sign-in");
    const nonce = (h) => h["content-security-policy"].match(/'nonce-([^']+)'/)?.[1];
    expect(nonce(again)).not.toBe(nonce(doc));
  });

  for (const [path, method] of [
    ["/rpc/me/get", "POST"],
    ["/api/auth/ok", "GET"],
    ["/features/", "GET"],
  ]) {
    test(`${method} ${path} carries the headers`, async ({ device }) => {
      const { page } = await device("headers");
      common(await headersOf(page.request, path, method));
    });
  }

  test("the page carries its policy as a <meta> too", async ({ device }) => {
    const { page } = await device("headers");
    await page.goto("/sign-in");
    await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute(
      "content",
      /'nonce-/,
    );
  });
});

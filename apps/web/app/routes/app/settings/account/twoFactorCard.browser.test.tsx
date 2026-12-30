import type { DeviceRoute } from "../../../../../test/device";

import { accountSettings } from "@caretook/data/i18n";
import { describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { authMessages } from "~/lib/auth/authMessages";
import { cachedSessionUser } from "~/lib/auth/session";
import { qrSvg } from "~/lib/core/qrSvg";
import { textOf } from "~/lib/i18n/text";
import * as settingsLayout from "../layout/route";
import * as signIn from "../sign-in/route";
import { switchSession } from "./sessionWorld";
import { BACKUP_CODES_HELP, SCAN_QR } from "./TwoFactorCard";
import { CODE_REQUIRED, TURNED_OFF, WRONG_CODE, WRONG_PASSWORD } from "./useTwoFactor";
import { renderWithDevice } from "../../../../../test/device";
import { TEST_USER } from "../../../../../test/fixtures";

// The real QR maker, as a spy a test can make fail.
vi.mock("~/lib/core/qrSvg", { spy: true });

// The two-factor card: turning it on behind the password, setup's QR code, key, link
// and code, the backup codes from the enable answer shown once, and new codes
// and turning it off behind the password. That the server keeps setup pending
// until a code verifies, and replaces the session, is Better Auth's.

const URL = "/app/settings/sign-in";
const ROUTES: DeviceRoute[] = [
  {
    path: "/app/settings",
    module: settingsLayout,
    children: [{ path: URL, module: signIn }],
  },
];

const PASSWORD = "lantern orchard ribbon";
const SECRET = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
const TOTP_URI = `otpauth://totp/Caretook:alex.moreno%40example.com?secret=${SECRET}&issuer=Caretook&digits=6&period=30`;
const RIGHT_CODE = "246810";
const SETUP_CODES = Array.from({ length: 10 }, (_, i) => `setup-${String(i).padStart(4, "0")}`);
const NEW_CODES = Array.from({ length: 10 }, (_, i) => `fresh-${String(i).padStart(4, "0")}`);

/** Better Auth's error answer. */
const refused = (code: string, status = 400) => Response.json({ code, message: code }, { status });

/** Better Auth's two-factor endpoints and `/get-session`, recording what's sent. */
const authServer = (on = false) => {
  const server = {
    on,
    sent: [] as { path: string; body: unknown }[],
    log: [] as string[],
    api: {} as Record<string, (input: unknown) => unknown>,
  };
  const passwordOk = (body: unknown) => (body as { password?: string }).password === PASSWORD;
  const endpoint = (path: string, answer: (body: unknown) => unknown) => {
    server.api[`/api/auth/two-factor/${path}`] = (body) => {
      server.sent.push({ path, body });
      server.log.push(path);
      return answer(body);
    };
  };
  server.api["me.get"] = () => ({ id: TEST_USER.id, avatar: { color: null, icon: null } });
  server.api["me.signInRule"] = () => ({ passkeyOnly: false });
  server.api["/api/auth/passkey/list-user-passkeys"] = () => [];
  server.api["/api/auth/get-session"] = () => {
    server.log.push("session");
    return {
      session: { id: "session-fictional", userId: TEST_USER.id },
      user: { ...TEST_USER, emailVerified: true, twoFactorEnabled: server.on },
    };
  };
  endpoint("enable", (body) =>
    passwordOk(body)
      ? { method: "totp", totpURI: TOTP_URI, backupCodes: SETUP_CODES }
      : refused("INVALID_PASSWORD"),
  );
  endpoint("verify-totp", (body) => {
    if ((body as { code?: string }).code !== RIGHT_CODE) return refused("INVALID_CODE", 401);
    server.on = true;
    return { token: "token-fictional", user: { ...TEST_USER } };
  });
  endpoint("generate-backup-codes", (body) =>
    passwordOk(body) ? { status: true, backupCodes: NEW_CODES } : refused("INVALID_PASSWORD"),
  );
  endpoint("disable", (body) => {
    if (!passwordOk(body)) return refused("INVALID_PASSWORD");
    server.on = false;
    return { status: true };
  });
  return server;
};

const open = (server: ReturnType<typeof authServer> | null, on = false) =>
  renderWithDevice({
    route: ROUTES,
    url: URL,
    user: { ...TEST_USER, twoFactorEnabled: on },
    ...(server ? { api: server.api, connected: true } : {}),
  });

const card = () => page.getByRole("region", { name: "Two-factor sign-in" });
const state = () => card().getByCss("[data-two-factor]");
const press = (name: string) => userEvent.click(card().getByRole("button", { name, exact: true }));
const typePassword = (password: string) => userEvent.fill(card().getByLabelText(/Your password/), password);
const typeCode = (code: string) => userEvent.fill(card().getByLabelText(/6-digit code/), code);
const qrCode = () => document.querySelector("[data-two-factor-qr]");
/** The setup step's sentence, as shown. */
const sentence = () => document.querySelector("[data-otpauth]")?.closest("p")?.textContent;
const shownCodes = () =>
  Array.from(document.querySelectorAll("[data-backup-codes] li"), (li) => li.textContent);

describe("the two-factor card", () => {
  test("turning on asks for the password; a wrong one says so and shows no key", async () => {
    const server = authServer();
    await open(server);
    await expect.element(state()).toHaveAttribute("data-two-factor", "off");
    await press("Turn on");
    await typePassword("not my password");
    await press("Continue");
    await expect.element(card().getByRole("alert")).toHaveTextContent(WRONG_PASSWORD);
    expect(server.sent).toEqual([{ path: "enable", body: { password: "not my password" } }]);
    expect(document.querySelector("[data-setup-key]")).toBeNull();
    await expect.element(state()).toHaveAttribute("data-two-factor", "password");
  });

  test("the cookie someone else's now, a setup code is refused and never tried on their account", async () => {
    const server = authServer();
    await open(server);
    await press("Turn on");
    await typePassword(PASSWORD);
    await press("Continue");
    await expect.element(card().getByCss("[data-setup-key]")).toBeVisible();
    const { refused: named } = switchSession();
    await typeCode(RIGHT_CODE);
    await press("Turn on");
    await expect.element(card().getByRole("alert")).toHaveTextContent(authMessages.failed);
    expect(named).toEqual(["/api/auth/two-factor/verify-totp"]);
    expect(server.log).toEqual(["enable"]);
    expect(shownCodes()).toEqual([]);
  });

  test("setup shows the key, the link and its QR code, which no other step shows; a wrong code stays off; the right one shows the enable answer's codes", async () => {
    const server = authServer();
    await open(server);
    await expect.element(state()).toHaveAttribute("data-two-factor", "off");
    expect(qrCode()).toBeNull();
    await press("Turn on");
    await expect.element(state()).toHaveAttribute("data-two-factor", "password");
    expect(qrCode()).toBeNull();
    await typePassword(PASSWORD);
    await press("Continue");
    await expect.element(card().getByCss("[data-setup-key]")).toHaveTextContent(SECRET);
    const image = card().getByRole("img", { name: textOf(accountSettings)("twoFactor.qrCode") });
    await expect.element(image).toBeVisible();
    const src = image.element().getAttribute("src") ?? "";
    expect(decodeURIComponent(src)).toBe(`data:image/svg+xml,${await qrSvg(TOTP_URI)}`);
    // It's drawn: the browser took the SVG as an image.
    await expect.poll(() => (image.element() as HTMLImageElement).naturalWidth).toBeGreaterThan(0);
    const link = card().getByCss("[data-otpauth]");
    await expect.element(link).toHaveAttribute("href", TOTP_URI);
    expect(link.element().getAttribute("href")).toMatch(/^otpauth:\/\//);

    await typeCode("12345");
    await press("Turn on");
    await expect.element(card().getByRole("alert")).toHaveTextContent(CODE_REQUIRED);
    expect(server.log).toEqual(["enable"]);

    await typeCode("135791");
    await press("Turn on");
    await expect.element(card().getByRole("alert")).toHaveTextContent(WRONG_CODE);
    await expect.element(state()).toHaveAttribute("data-two-factor", "setup");
    expect(server.on).toBe(false);

    await typeCode("246 810");
    await press("Turn on");
    await expect.element(card().getByText(BACKUP_CODES_HELP)).toBeVisible();
    expect(shownCodes()).toEqual(SETUP_CODES);
    expect(qrCode()).toBeNull();
    expect(server.sent.at(-1)).toEqual({ path: "verify-totp", body: { code: RIGHT_CODE } });
    // The session is checked at once, and the known user says it's on.
    await expect.poll(() => cachedSessionUser()?.twoFactorEnabled).toBe(true);
    expect(server.log).not.toContain("generate-backup-codes");
    expect(server.log.slice(server.log.lastIndexOf("verify-totp"))).toEqual(["verify-totp", "session"]);

    await press("Done");
    await expect.element(state()).toHaveAttribute("data-two-factor", "on");
    expect(document.querySelector("[data-backup-codes]")).toBeNull();
    expect(qrCode()).toBeNull();
  });

  test("a QR code that can't load leaves the link, the key and the code box, and setup doesn't say to scan it", async () => {
    vi.mocked(qrSvg).mockClear().mockRejectedValueOnce(new Error("didn't load"));
    await open(authServer());
    await press("Turn on");
    await typePassword(PASSWORD);
    await press("Continue");
    await expect.element(card().getByCss("[data-setup-key]")).toHaveTextContent(SECRET);
    await expect.poll(() => vi.mocked(qrSvg).mock.calls.length).toBe(1);
    // The space kept for the image goes too: the form starts with its words.
    await expect
      .poll(() => document.querySelector("[data-otpauth]")?.closest("form")?.firstElementChild?.tagName)
      .toBe("P");
    expect(qrCode()).toBeNull();
    await expect.poll(sentence).not.toContain(SCAN_QR);
    expect(window.optionalChunks).toBe(0);
    await expect.element(card().getByCss("[data-otpauth]")).toHaveAttribute("href", TOTP_URI);
    await typeCode(RIGHT_CODE);
    await press("Turn on");
    await expect.element(card().getByText(BACKUP_CODES_HELP)).toBeVisible();
    expect(shownCodes()).toEqual(SETUP_CODES);
  });

  test("setup says to scan the QR code while it loads and once it shows", async () => {
    let load = () => {};
    vi.mocked(qrSvg).mockImplementationOnce(
      (text) => new Promise((resolve, reject) => (load = () => void qrSvg(text).then(resolve, reject))),
    );
    await open(authServer());
    await press("Turn on");
    await typePassword(PASSWORD);
    await press("Continue");
    await expect.element(card().getByCss("[data-setup-key]")).toHaveTextContent(SECRET);
    expect(qrCode()).toBeNull();
    expect(sentence()).toContain(SCAN_QR);

    await expect.poll(() => (load(), qrCode())).not.toBeNull();
    expect(sentence()).toContain(SCAN_QR);
  });

  test("on: new backup codes and turning off each need the password; off returns to off", async () => {
    const server = authServer(true);
    await open(server, true);
    await expect.element(state()).toHaveAttribute("data-two-factor", "on");

    await press("New backup codes");
    await typePassword("not my password");
    await press("Make new codes");
    await expect.element(card().getByRole("alert")).toHaveTextContent(WRONG_PASSWORD);
    await typePassword(PASSWORD);
    await press("Make new codes");
    await expect.element(card().getByText(BACKUP_CODES_HELP)).toBeVisible();
    expect(shownCodes()).toEqual(NEW_CODES);
    expect(server.sent.at(-1)).toEqual({ path: "generate-backup-codes", body: { password: PASSWORD } });
    await press("Done");

    await press("Turn off");
    await typePassword("not my password");
    await press("Turn off");
    await expect.element(card().getByRole("alert")).toHaveTextContent(WRONG_PASSWORD);
    expect(server.on).toBe(true);
    await typePassword(PASSWORD);
    await press("Turn off");
    await expect.element(state()).toHaveAttribute("data-two-factor", "off");
    await expect.element(card().getByRole("status")).toHaveTextContent(TURNED_OFF);
    expect(server.sent.at(-1)).toEqual({ path: "disable", body: { password: PASSWORD } });
    await expect.poll(() => cachedSessionUser()?.twoFactorEnabled).toBe(false);
  });

  test("offline says so, and a double tap sends one request", async () => {
    const offline = await open(null);
    await press("Turn on");
    await typePassword(PASSWORD);
    await press("Continue");
    await expect.element(card().getByRole("alert")).toHaveTextContent(authMessages.offline);
    await offline.screen.unmount();

    const server = authServer();
    await open(server);
    await press("Turn on");
    await typePassword(PASSWORD);
    await userEvent.dblClick(card().getByRole("button", { name: "Continue" }));
    await expect.element(card().getByCss("[data-setup-key]")).toBeVisible();
    expect(server.log.filter((path) => path === "enable")).toHaveLength(1);
  });
});

// With a passkey on the account the card's own words change, and a change here
// reaches the others: they share what's known (the rule itself: passkeysCard).
describe("on an account with a passkey", () => {
  const words = accountSettings.text;
  const passkeys = () => page.getByRole("region", { name: "Passkeys" });
  const withPasskey = (on: boolean) => {
    const server = authServer(on);
    server.api["/api/auth/passkey/list-user-passkeys"] = () => [
      { id: "pk-1", name: null, aaguid: null, createdAt: "2026-03-14T10:00:00.000Z" },
    ];
    return server;
  };

  test("turning it off says first what that does to the password, and then the Passkeys card says it", async () => {
    await open(withPasskey(true), true);
    await expect.element(card().getByText(words.twoFactor.onPasskey)).toBeVisible();
    await expect.element(passkeys().getByText(words.passkeys.signsInWithCode)).toBeVisible();
    // Only turning it off does that.
    await press("New backup codes");
    await expect.element(card().getByLabelText(/Your password/)).toBeVisible();
    expect(card().getByText(words.twoFactor.turnOffPasskey).elements()).toHaveLength(0);
    await press("Cancel");
    await press("Turn off");
    await expect.element(card().getByText(words.twoFactor.turnOffPasskey)).toBeVisible();
    await typePassword(PASSWORD);
    await press("Turn off");
    await expect.element(card().getByText(words.twoFactor.offPasskey)).toBeVisible();
    await expect.element(passkeys().getByText(words.passkeys.signsIn)).toBeVisible();
  });

  test("where only a passkey signs in, the backup codes say another admin comes first, not that they sign in alone (B-4828)", async () => {
    const server = withPasskey(true);
    server.api["me.signInRule"] = () => ({ passkeyOnly: true });
    await open(server, true);
    await expect.element(card().getByText(words.twoFactor.onOnlyPasskey)).toBeVisible();
    await press("New backup codes");
    await typePassword(PASSWORD);
    await press("Make new codes");
    await expect.element(card().getByText(words.twoFactor.backupCodesOnlyPasskey)).toBeVisible();
    expect(card().getByText(BACKUP_CODES_HELP).elements()).toHaveLength(0);
    // One solid button on the page: the password card's own (B-4848).
    const fill = (el: Element) => getComputedStyle(el).backgroundColor;
    const save = page.getByRole("region", { name: "Password" }).getByRole("button", { name: /^Save/ });
    expect(fill(card().getByRole("button", { name: "Done" }).element())).not.toBe(fill(save.element()));
  });

  test("while what signs in can't be told, the backup codes don't say what one does", async () => {
    const server = withPasskey(true);
    server.api["me.signInRule"] = () => Response.json({}, { status: 503 });
    await open(server, true);
    await press("New backup codes");
    await typePassword(PASSWORD);
    await press("Make new codes");
    await expect.element(card().getByText(words.twoFactor.backupCodesKeep, { exact: true })).toBeVisible();
    expect(shownCodes()).toEqual(NEW_CODES);
  });

  test("with none, turning it off says nothing of passkeys", async () => {
    const server = authServer(true);
    await open(server, true);
    await expect.element(passkeys().getByText("No passkeys yet.")).toBeVisible();
    await expect.element(card().getByText(words.twoFactor.on)).toBeVisible();
    await press("Turn off");
    await expect.element(card().getByLabelText(/Your password/)).toBeVisible();
    expect(card().getByText(words.twoFactor.turnOffPasskey).elements()).toHaveLength(0);
  });
});

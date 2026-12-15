import type { DeviceRoute } from "../../../../../test/device";

import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { authMessages } from "~/lib/auth/authMessages";
import * as settingsLayout from "../layout/route";
import { EMAIL_CHANGE_ASKED, EMAIL_REQUIRED, SAME_EMAIL } from "./EmailCard";
import * as account from "./route";
import { SAVE_UNREACHED } from "./saveFailure";
import { switchSession } from "./sessionWorld";
import { apiCalls } from "../../../../../test/api";
import { renderWithDevice } from "../../../../../test/device";
import { TEST_USER } from "../../../../../test/fixtures";

// The Email card: asking for a change through Better Auth's `/change-email`,
// what's refused before a call, and failures that keep the text. The emails
// and the change itself are the server's.

const URL = "/app/settings/account";
const CHANGE = "/api/auth/change-email";
const NEW_EMAIL = "robin.new@example.com";
const ROUTES: DeviceRoute[] = [
  { path: "/app/settings", module: settingsLayout, children: [{ path: URL, module: account }] },
];

const open = async (changeEmail: () => unknown = () => ({ status: true })) => {
  const calls = apiCalls();
  const api = calls.record({
    "me.get": () => ({ id: TEST_USER.id, avatar: { color: null, icon: null } }),
    [CHANGE]: changeEmail,
  });
  await renderWithDevice({ route: ROUTES, url: URL, api, connected: true });
  return calls;
};

/** Better Auth's error answer. */
const refused = (code: string, status: number) => () => Response.json({ code, message: code }, { status });

const card = () => page.getByRole("region", { name: "Email", exact: true });
const field = () => card().getByRole("textbox", { name: /New email/ });
const submit = async (email: string) => {
  await userEvent.fill(field(), email);
  await userEvent.click(card().getByRole("button", { name: "Save" }));
};

describe("the Email card", () => {
  test("saving sends the trimmed address, says to check the inbox and clears the field", async () => {
    const calls = await open();
    await submit(`  ${NEW_EMAIL}  `);
    await expect.element(card().getByRole("status")).toHaveTextContent(EMAIL_CHANGE_ASKED);
    expect(calls.of(CHANGE)).toEqual([{ newEmail: NEW_EMAIL }]);
    await expect.element(field()).toHaveValue("");
    // Nothing changes until both inboxes have answered.
    await expect.element(card().getByText(TEST_USER.email, { exact: true })).toBeVisible();
  });

  test("the current address (in capitals too), an empty one, and something that isn't an address are refused without a call", async () => {
    const calls = await open();
    for (const [typed, message] of [
      // Each message in turn, so each row shows its own.
      [TEST_USER.email, SAME_EMAIL],
      ["  ", EMAIL_REQUIRED],
      [` ${TEST_USER.email.toUpperCase()} `, SAME_EMAIL],
      ["robin", EMAIL_REQUIRED],
    ] as const) {
      await submit(typed);
      await expect.element(field()).toHaveAttribute("aria-invalid", "true");
      await expect.element(card().getByText(message)).toBeVisible();
    }
    expect(calls.of(CHANGE)).toEqual([]);
  });

  test("an address the server can't read marks the field and keeps the text", async () => {
    await open(refused("VALIDATION_ERROR", 400));
    await submit("robin@example");
    await expect.element(card().getByText(EMAIL_REQUIRED)).toBeVisible();
    await expect.element(field()).toHaveValue("robin@example");
  });

  test.each([
    ["rate-limited", refused("TOO_MANY_REQUESTS", 429), authMessages.tooManyTries],
    ["refused", refused("NOPE", 403), authMessages.failed],
  ])("%s, it says so and keeps the text", async (_, answer, message) => {
    const calls = await open(answer);
    await submit(NEW_EMAIL);
    await expect.element(card().getByRole("alert")).toHaveTextContent(message);
    expect(calls.of(CHANGE)).toHaveLength(1);
    await expect.element(field()).toHaveValue(NEW_EMAIL);
  });

  test("the cookie someone else's now, it's refused: nothing is asked for, and the text stays", async () => {
    const calls = await open();
    const { refused: named } = switchSession();
    await submit(NEW_EMAIL);
    await expect.element(card().getByRole("alert")).toHaveTextContent(authMessages.failed);
    expect(named).toEqual([CHANGE]);
    expect(calls.of(CHANGE)).toEqual([]);
    await expect.element(field()).toHaveValue(NEW_EMAIL);
    expect(card().getByText(EMAIL_CHANGE_ASKED).elements()).toHaveLength(0);
  });

  test("offline, it says it needs a connection and keeps the text", async () => {
    await renderWithDevice({ route: ROUTES, url: URL });
    await submit(NEW_EMAIL);
    await expect.element(card().getByRole("alert")).toHaveTextContent(SAVE_UNREACHED);
    await expect.element(field()).toHaveValue(NEW_EMAIL);
  });
});

import type { DeviceRoute } from "../../../../../test/device";

import { ERRORS } from "@caretook/data/errors";
import { common } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import * as settingsLayout from "../layout/route";
import { DELETE_OFFLINE, deleteWaiting } from "./DeleteAccountCard";
import * as account from "./route";
import { sessionOf, switchSession } from "./sessionWorld";
import { BLOCKERS_FAILED, DELETE_UNANSWERED } from "./useDeleteAccount";
import { apiCalls, refusal } from "../../../../../test/api";
import { storedDatabases } from "../../../../../test/database";
import { renderWithDevice } from "../../../../../test/device";
import { waitUntil } from "../../../../../test/found";
import { TEST_GROUP, TEST_RECIPIENT, TEST_USER } from "../../../../../test/fixtures";

// The Delete my account card: the groups in the way with a way to each one's
// Members page, else a confirm that asks for the email, then one
// `account.delete` and the app's own sign-out; a refusal's message, and what
// happens when the server's answer was lost. What deletion does is the
// server's, pinned in its integration tests; the wipe is the sign-out route's.

// In IndexedDB: in memory this file hung in CI once (run 48287776655) and passed every run here, so its
// race is still unfound; filed in the backlog.
storedDatabases();

const URL_PATH = "/app/settings/account";

/** The page, and a /sign-out that records its posts. */
const routes = () => {
  const posts: string[] = [];
  const named: unknown[] = [];
  const list: DeviceRoute[] = [
    { path: "/app/settings", module: settingsLayout, children: [{ path: URL_PATH, module: account }] },
    {
      path: "/sign-out",
      module: {
        clientAction: async ({ request }: { request: Request }) => {
          posts.push(request.method);
          named.push((await request.formData()).get("userId"));
          return null;
        },
        default: () => <p>Signed out</p>,
      },
    },
  ];
  return { list, posts, named };
};

const LOST = () => {
  throw new TypeError("Failed to fetch");
};
const SIGNED_OUT = () =>
  Response.json(
    { json: { defined: false, code: "UNAUTHORIZED", status: 401, message: "Unauthorized" }, meta: [] },
    { status: 401 },
  );
const BLOCKERS = [
  { id: TEST_GROUP.id, name: TEST_GROUP.name },
  { id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b02", name: "Okafor Family" },
];

/** Each answer in turn, the last one again after that. */
const inTurn = (...answers: (() => unknown)[]) => {
  let next = 0;
  return () => answers[Math.min(next++, answers.length - 1)]?.();
};

const open = async ({
  blockers = () => [],
  remove = () => ({ userId: TEST_USER.id }),
  connected = true,
  waiting = 0,
  session = () => sessionOf(TEST_USER),
}: {
  blockers?: () => unknown;
  remove?: () => unknown;
  connected?: boolean;
  waiting?: number;
  session?: () => unknown;
} = {}) => {
  const calls = apiCalls();
  const { list, posts, named } = routes();
  const api = calls.record({
    "me.get": () => ({ id: TEST_USER.id, avatar: { color: null, icon: null } }),
    "account.deleteBlockers": blockers,
    "account.delete": remove,
    // A check of the session finds it still there.
    "/api/auth/get-session": session,
  });
  const device = await renderWithDevice({ route: list, url: URL_PATH, api, connected });
  for (let i = 0; i < waiting; i++)
    await device.db.powersync.execute(
      `INSERT INTO timeline_entry (id, group_id, recipient_id, kind, occurred_at, title)
       VALUES (?, ?, ?, 'note', '2027-06-09T12:00:00.000000Z', ?)`,
      [crypto.randomUUID(), TEST_GROUP.id, TEST_RECIPIENT.id, `Fictional note ${i}`],
    );
  await device.settle();
  return { device, calls, posts, named };
};

const card = () => page.getByRole("region", { name: "Delete my account" });
/** The card's own button, first: a closing dialog's is still there while it fades. */
const deleteButton = () => card().getByRole("button", { name: "Delete account" }).first();
const alert = () => card().getByRole("alert");
const dialog = () => card().getByRole("dialog");
const confirmButton = () => dialog().getByRole("button", { name: "Delete account" });

const ask = async () => {
  // A refusal shows before its attempt ends (a session check may follow), and till then the card's
  // button is busy under another name: a click would take the closing dialog's disabled button and
  // wait on it for good. Enabled, the match is the card's own.
  await expect.element(deleteButton()).toBeEnabled();
  await userEvent.click(deleteButton());
  await expect.element(dialog()).toBeVisible();
};
const typeEmail = (email: string) => userEvent.fill(dialog().getByRole("textbox"), email);
const closed = () => waitUntil(() => !document.querySelector("dialog[open]"));
const confirmDelete = async () => {
  await ask();
  await typeEmail(TEST_USER.email);
  await userEvent.click(confirmButton());
  await closed();
};

describe("the Delete my account card", () => {
  test("is the page's last card", async () => {
    await open();
    await expect.element(deleteButton()).toBeVisible();
    const cards = [...document.querySelectorAll("main section")];
    expect(cards.at(-1)).toBe(card().element());
  });

  test("groups in the way are listed with links to Members, and there's no delete button", async () => {
    await open({ blockers: () => BLOCKERS });
    for (const { id, name } of BLOCKERS)
      await expect
        .element(card().getByRole("link", { name }))
        .toHaveAttribute("href", appUrls.groupSettings(id, "members"));
    expect(card().getByRole("link").elements()).toHaveLength(BLOCKERS.length);
    expect(card().getByRole("button").elements()).toHaveLength(0);
    expect(card().element().querySelector("input")).toBeNull();
  });

  test("a wrong email keeps the button off, Enter included; Cancel forgets what was typed", async () => {
    const { calls, posts } = await open();
    await ask();
    await expect.element(confirmButton()).toBeDisabled();
    await typeEmail("someone.else@example.com");
    await userEvent.keyboard("{Enter}");
    await expect.element(confirmButton()).toBeDisabled();
    await typeEmail(TEST_USER.email);
    await expect.element(confirmButton()).toBeEnabled();
    await userEvent.click(dialog().getByRole("button", { name: "Cancel" }));
    await closed();
    await ask();
    await expect.element(dialog().getByRole("textbox")).toHaveValue("");
    expect(calls.of("account.delete")).toEqual([]);
    expect(posts).toEqual([]);
  });

  test("the right email, whatever its capitals, deletes the account once and then signs out", async () => {
    const { calls, posts, named, device } = await open();
    await ask();
    const typed = ` ${TEST_USER.email.toUpperCase()} `;
    await typeEmail(typed);
    await userEvent.click(confirmButton());
    await expect.poll(() => posts).toEqual(["POST"]);
    expect(calls.of("account.delete")).toEqual([{ confirmEmail: typed }]);
    await expect.poll(() => named).toEqual([TEST_USER.id]);
    await expect.poll(() => device.location()).toBe("/sign-out");
  });

  test("changes waiting to upload are named in the confirm, and don't stop the sign-out", async () => {
    const { posts } = await open({ waiting: 2 });
    await ask();
    await expect.element(dialog().getByText(deleteWaiting(2))).toBeVisible();
    await typeEmail(TEST_USER.email);
    await userEvent.click(confirmButton());
    await expect.poll(() => posts).toEqual(["POST"]);
  });

  test("the page's Sign out names the user it was loaded for", async () => {
    const { posts, named } = await open();
    await userEvent.click(page.getByRole("button", { name: "Sign out" }));
    await expect.poll(() => named).toEqual([TEST_USER.id]);
    expect(posts).toEqual(["POST"]);
  });

  test("a staff account's refusal shows its message and signs nobody out", async () => {
    const { posts } = await open({ remove: () => refusal("accountDeletionService:staffAccount") });
    await confirmDelete();
    await expect.element(alert()).toHaveTextContent(ERRORS["accountDeletionService:staffAccount"].message);
    await expect.element(deleteButton()).toBeEnabled();
    expect(posts).toEqual([]);
  });

  test("a group in the way found only on deleting is listed", async () => {
    const { calls, posts } = await open({
      blockers: inTurn(
        () => [],
        () => BLOCKERS.slice(0, 1),
      ),
      remove: () => refusal("accountDeletionService:lastOwner"),
    });
    await confirmDelete();
    await expect.element(card().getByRole("link", { name: TEST_GROUP.name })).toBeVisible();
    await expect.poll(() => card().getByRole("button").elements()).toHaveLength(0);
    expect(calls.of("account.deleteBlockers")).toHaveLength(2);
    expect(posts).toEqual([]);
  });

  test("a lost answer says so; a retry that finds the session gone signs out", async () => {
    const { posts } = await open({ remove: inTurn(LOST, SIGNED_OUT) });
    await confirmDelete();
    await expect.element(alert()).toHaveTextContent(DELETE_UNANSWERED);
    expect(posts).toEqual([]);
    await confirmDelete();
    await expect.poll(() => posts).toEqual(["POST"]);
  });

  test("a session that ended before anything was deleted isn't wiped", async () => {
    const { posts, calls } = await open({ remove: SIGNED_OUT });
    await confirmDelete();
    await expect.element(alert()).toBeVisible();
    await expect.poll(() => calls.of("/api/auth/get-session").length).toBeGreaterThan(0);
    expect(posts).toEqual([]);
  });

  test("a retry with nobody signed in signs out; one that can't tell doesn't", async () => {
    const { posts } = await open({
      remove: inTurn(LOST, SIGNED_OUT),
      session: inTurn(LOST, LOST, () => null),
    });
    await confirmDelete();
    await expect.element(alert()).toHaveTextContent(DELETE_UNANSWERED);
    await confirmDelete();
    await expect.element(alert()).toHaveTextContent(common.text.errors.signedOut);
    expect(posts).toEqual([]);
    await confirmDelete();
    await expect.poll(() => posts).toEqual(["POST"]);
  });

  test("a failed check of the groups offers another try", async () => {
    await open({ blockers: inTurn(LOST, () => []) });
    await expect.element(card().getByText(BLOCKERS_FAILED)).toBeVisible();
    await userEvent.click(card().getByRole("button", { name: "Try again" }));
    await expect.element(deleteButton()).toBeEnabled();
  });

  test("an open confirm stays when the connection drops, with its button off", async () => {
    const { device } = await open();
    await ask();
    await typeEmail(TEST_USER.email);
    device.connect(false);
    await expect.element(dialog().getByText(DELETE_OFFLINE)).toBeVisible();
    await expect.element(dialog().getByRole("textbox")).toHaveValue(TEST_USER.email);
    await expect.element(confirmButton()).toBeDisabled();
  });

  test("offline, it needs a connection; back online it checks the groups", async () => {
    const { device, calls } = await open({ connected: false });
    await expect.element(card().getByText(DELETE_OFFLINE)).toBeVisible();
    expect(card().getByRole("button").elements()).toHaveLength(0);
    expect(card().element().querySelector("input")).toBeNull();
    expect(calls.of("account.deleteBlockers")).toEqual([]);
    device.connect(true);
    await expect.element(deleteButton()).toBeEnabled();
    await expect.element(card().getByText(DELETE_OFFLINE)).not.toBeInTheDocument();
  });
});

describe("the cookie someone else's now, in a tab that hasn't checked", () => {
  test("deleting is refused: their account is never deleted, nobody's signed out or wiped", async () => {
    const { calls, posts } = await open();
    await expect.element(deleteButton()).toBeVisible();
    const { refused, asked } = switchSession({ answered: 0 });
    await confirmDelete();
    await expect.element(alert()).toHaveTextContent(common.text.errors.signedOut);
    await expect.element(deleteButton()).toBeEnabled();
    expect(refused).toContain("account.delete");
    expect(calls.of("account.delete")).toEqual([]);
    expect(posts).toEqual([]);
    expect(asked()).toBe(1);
  });

  test("a retry after a lost answer doesn't sign them out or wipe their copy", async () => {
    const { calls, posts } = await open({ remove: LOST });
    await confirmDelete();
    await expect.element(alert()).toHaveTextContent(DELETE_UNANSWERED);
    const { refused, asked } = switchSession({ answered: 1 });
    await confirmDelete();
    await expect.element(alert()).toHaveTextContent(common.text.errors.signedOut);
    await expect.element(deleteButton()).toBeEnabled();
    expect(refused).toContain("account.delete");
    expect(calls.of("account.delete")).toHaveLength(1);
    expect(posts).toEqual([]);
    // Asked before deciding, then by the check that shows whose session it is.
    expect(asked()).toBe(2);
  });

  test("the groups in their way aren't read or shown", async () => {
    const { device, calls } = await open({ blockers: () => BLOCKERS, connected: false });
    const { refused } = switchSession();
    device.connect(true);
    await expect.element(card().getByText(BLOCKERS_FAILED)).toBeVisible();
    expect(refused).toContain("account.deleteBlockers");
    expect(calls.of("account.deleteBlockers")).toEqual([]);
    expect(card().getByRole("link").elements()).toHaveLength(0);
  });
});

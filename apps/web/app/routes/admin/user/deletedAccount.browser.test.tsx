import type { StaffCapability } from "@caretook/data/schema";
import type { AccountActionRequest } from "./accountActions";

import { staffCapabilities } from "@caretook/data/schema";
import { ORPCError } from "@orpc/client";
import { page, userEvent } from "vitest/browser";
import { describe, expect, test } from "vitest";
import { adminFx } from "../../../../test/adminFixtures";
import { found } from "../../../../test/found";
import { getByCss } from "../../../../test/locators";
import { recordsDeletedMessage } from "../accountDeletion";
import { adminTime } from "../accountDisplay";
import { openAdmin, postedForms } from "../adminWorld";
import * as audit from "../audit/route";
import {
  DELETE_RECORDS_COPY,
  DELETE_RECORDS_TERMS,
  DELETE_RECORDS_WORD,
  NO_RECORDS,
  RECORDS_FAILED,
  recordsToDeleteText,
} from "./accountActions";
import { loadAccountPage } from "./accountPage";
import * as user from "./route";
import { runAccountAction } from "./runAccountAction";

// A deleted account's staff page: the date and Delete their records, who gets
// it and who the 404, and that the audit list leaves the emptied todos' ids
// out. What the server deletes: packages/api/src/admin's integration tests.

const ID = "5a7d0c00-cccc-4000-8000-000000000009";
const DELETED_AT = "2027-06-02T18:30:00.000Z";
const COUNTS = { entries: 12, todos: 3, emptied: 1 };

const openDeleted = async (answer: (form: FormData) => unknown, losses?: () => unknown) => {
  const posted = postedForms(answer);
  const device = await openAdmin({
    routes: {
      path: "/admin/users/:userId",
      module: user,
      loaderData: { userId: ID, deletedAt: DELETED_AT },
      actionResult: posted.actionResult,
    },
    url: `/admin/users/${ID}`,
    api: losses ? { "admin.users.recordsToDelete": losses } : {},
  });
  return { screen: device.screen, posts: posted.posts };
};

const openDialog = () => document.querySelector("dialog[open]");
const dialog = () => page.getByRole("dialog");
const reason = () => dialog().getByRole("textbox", { name: /Reason/ });
const word = () => dialog().getByRole("textbox", { name: new RegExp(DELETE_RECORDS_WORD) });
const confirm = () => dialog().getByRole("button", { name: DELETE_RECORDS_COPY.confirm, exact: true });
const lines = (part: "goes" | "stays" | "notes") =>
  [...document.querySelectorAll(`dialog[open] [data-${part}] li`)].map((li) => li.textContent);
// By its place: a closing dialog still has its own button of that name.
const open = async () => {
  await userEvent.click(getByCss(`[data-help-action="deleteRecords"] > button`));
  await expect.poll(openDialog).not.toBeNull();
};

describe("a deleted account's page", () => {
  test("says when, and has nothing of a live account's", async () => {
    const { screen } = await openDeleted(() => ({ ok: true, message: "" }));
    await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
    const at = await found(() => document.querySelector("[data-deleted-at] time"));
    expect(at.textContent).toBe(adminTime(DELETED_AT));
    expect([...document.querySelectorAll("[data-user-section]")]).toHaveLength(1);
    expect([...document.querySelectorAll("[data-help-action]")]).toHaveLength(1);
  });

  test("Delete their records: says what goes and stays, waits for the reason and the word, posts both and says what went", async () => {
    const { screen, posts } = await openDeleted(() => ({ ok: true, message: recordsDeletedMessage(COUNTS) }));
    await open();
    expect(lines("goes")).toEqual(DELETE_RECORDS_TERMS.goes);
    expect(lines("stays")).toEqual(DELETE_RECORDS_TERMS.stays);
    expect(lines("notes")).toEqual(DELETE_RECORDS_TERMS.notes);

    await userEvent.fill(word(), DELETE_RECORDS_WORD);
    await expect.element(confirm()).toBeDisabled();
    await userEvent.fill(reason(), "Wrote in");
    await expect.element(confirm()).toBeEnabled();
    await userEvent.fill(word(), DELETE_RECORDS_WORD.toLowerCase());
    await expect.element(confirm()).toBeDisabled();
    await userEvent.fill(word(), DELETE_RECORDS_WORD);
    await userEvent.click(confirm());

    await expect.element(screen.getByText(recordsDeletedMessage(COUNTS))).toBeVisible();
    await expect.poll(openDialog).toBeNull();
    const post = { intent: "deleteRecords", reason: "Wrote in", confirmWord: DELETE_RECORDS_WORD };
    expect(posts).toEqual([post]);

    // Again: everything starts over.
    await open();
    await expect.element(word()).toHaveValue("");
    await userEvent.fill(reason(), "Once more");
    await userEvent.fill(word(), DELETE_RECORDS_WORD);
    await userEvent.click(confirm());
    await expect.poll(() => posts).toEqual([post, { ...post, reason: "Once more" }]);
  });

  test("each opening counts again what each group would lose: none left says so, and a failure leaves the confirm usable", async () => {
    const loss = adminFx.groupLoss({ isMember: false });
    const answers: unknown[] = [[loss], [], new Response(null, { status: 500 })];
    const { posts } = await openDeleted(
      () => ({ ok: true, message: "" }),
      () => answers.shift(),
    );
    expect(answers).toHaveLength(3);
    const cancel = async () => {
      await userEvent.click(dialog().getByRole("button", { name: "Cancel" }));
      await expect.poll(openDialog).toBeNull();
    };
    await open();
    await expect.element(dialog().getByText(recordsToDeleteText(loss))).toBeVisible();
    await expect.element(dialog().getByText(/Maya Lindqvist \(maya\.lindqvist@example\.com\)/)).toBeVisible();
    await cancel();
    await open();
    await expect.element(dialog().getByText(NO_RECORDS)).toBeVisible();
    await cancel();
    await open();
    await expect.element(dialog().getByText(RECORDS_FAILED)).toBeVisible();
    await userEvent.fill(reason(), "Wrote in");
    await userEvent.fill(word(), DELETE_RECORDS_WORD);
    await userEvent.click(confirm());
    await expect.poll(() => posts).toHaveLength(1);
  });

  test("a refusal stays in the dialog", async () => {
    await openDeleted(() => ({ ok: false, error: "Run it again.", issues: [] }));
    await open();
    await userEvent.fill(reason(), "Wrote in");
    await userEvent.fill(word(), DELETE_RECORDS_WORD);
    await userEvent.click(confirm());
    await expect.element(dialog().getByRole("alert")).toHaveTextContent("Run it again.");
    expect(openDialog()).not.toBeNull();
  });
});

describe("what the page loads", () => {
  const ADMIN = staffCapabilities(["admin"]);
  const SUPPORT = staffCapabilities(["support"]);
  type Staff = Parameters<typeof loadAccountPage>[0];
  /** The page's API: the account isn't there (`failure`), and was deleted at `deletedAt`. */
  const load = async (
    capabilities: readonly StaffCapability[],
    deletedAt: string | null,
    failure: Error = new ORPCError("NOT_FOUND"),
  ) => {
    const asked: string[] = [];
    const users = {
      get: () => Promise.reject(failure),
      deletedAt: ({ userId }: { userId: string }) => {
        asked.push(userId);
        return Promise.resolve(deletedAt);
      },
    };
    const staff = { api: { admin: { users } }, authUser: { id: "admin" }, capabilities };
    const loaded: unknown = await loadAccountPage(staff as unknown as Staff, ID).catch((e: unknown) => e);
    return { loaded: loaded instanceof Response ? loaded.status : loaded, asked };
  };

  test("an admin gets a deleted account's date", async () => {
    expect(await load(ADMIN, DELETED_AT)).toEqual({
      loaded: { userId: ID, deletedAt: DELETED_AT },
      asked: [ID],
    });
  });

  test("an unknown id is the 404", async () => {
    expect(await load(ADMIN, null)).toEqual({ loaded: 404, asked: [ID] });
  });

  test("a deleted one is the 404 for support, who never ask", async () => {
    expect(await load(SUPPORT, DELETED_AT)).toEqual({ loaded: 404, asked: [] });
  });

  test("what isn't an id is the 404, and any other failure stays one", async () => {
    expect(await load(ADMIN, DELETED_AT, new ORPCError("BAD_REQUEST"))).toEqual({ loaded: 404, asked: [] });
    const down = new Error("down");
    expect(await load(ADMIN, DELETED_AT, down)).toEqual({ loaded: down, asked: [] });
  });
});

describe("the posted action", () => {
  type Users = Parameters<typeof runAccountAction>[0];
  const request = (v: Partial<AccountActionRequest> = {}): AccountActionRequest => ({
    intent: "deleteRecords",
    reason: "Wrote in",
    confirmWord: DELETE_RECORDS_WORD,
    ...v,
  });
  const run = async (req: AccountActionRequest, answer: () => Promise<unknown>) => {
    const sent: unknown[] = [];
    const deleteRecords = (input: unknown) => {
      sent.push(input);
      return answer();
    };
    return { result: await runAccountAction({ deleteRecords } as unknown as Users, ID, req), sent };
  };

  test("deletes the records with the reason, and says what went", async () => {
    expect(await run(request(), () => Promise.resolve(COUNTS))).toEqual({
      result: { ok: true, message: recordsDeletedMessage(COUNTS) },
      sent: [{ userId: ID, reason: "Wrote in" }],
    });
  });

  test("without the word, nothing is sent", async () => {
    const { result, sent } = await run(request({ confirmWord: "" }), () => Promise.resolve(COUNTS));
    expect(result).toMatchObject({ ok: false });
    expect(sent).toEqual([]);
  });

  test("a refusal is shown in its own words", async () => {
    const refused = new ORPCError("CONFLICT", { status: 409, message: "Run it again." });
    const { result } = await run(request(), () => Promise.reject(refused));
    expect(result).toMatchObject({ ok: false, error: "Run it again." });
  });
});

test("the audit list doesn't print the emptied todos' ids", async () => {
  const emptied = "5a7d0c00-dddd-4000-8000-000000000001";
  const entry = adminFx.auditEntry({
    action: "user.recordsDeleted",
    targetUser: { id: ID, name: null, email: null },
    changes: { entries: [12, 0], todos: [3, 0], emptied: [null, [emptied]] },
  });
  await openAdmin({
    routes: {
      path: "/admin/audit",
      module: audit,
      loaderData: { count: 1, page: 1, pageSize: 50, entries: [entry], actors: [], filter: {}, pages: 1 },
    },
    url: "/admin/audit",
  });
  const row = await found(() => document.querySelector(`[data-audit-entry="${entry.id}"]`));
  expect([...row.querySelectorAll("ul li")]).toHaveLength(2);
  expect(document.body.textContent).not.toContain(emptied);
});

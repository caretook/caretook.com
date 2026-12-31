import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { createRoutesStub, Form, redirect } from "react-router";
import { signOutWarning } from "~/components/shell/SignOutDialog";
import { keepReport } from "~/lib/app-shell/waitingReports";
import { forgetDeviceFiles, wait } from "~/lib/documents/deviceFiles";
import { closeHandle, open, setTestDatabaseFile } from "~/lib/sync/client";
import { TEST_GROUP, TEST_RECIPIENT, TEST_USER } from "../../../test/fixtures";
import { timerSoon } from "../../../test/holdTimers";
import { SignOutForm } from "./SignOutForm";

// Sign out on the pages outside /app (an invite, an app's invite, the terms), over a real local
// database file that no screen has open: what waits on the person's own copy is counted at the press,
// and asked about before it's posted to /sign-out, which wipes it. All data is fictional.

const OTHER_USER = "6a1f0c2e-7b3d-4e5f-8a9b-0c1d2e3f4a5b";
const BACK = "/invite/a-token";

beforeEach(async () => {
  localStorage.clear();
  await forgetDeviceFiles();
  setTestDatabaseFile({
    dbFilename: `test-sign-out-form-${crypto.randomUUID()}.sqlite`,
    enableMultiTabs: false,
    useWebWorker: false,
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  setTestDatabaseFile(null);
  localStorage.clear();
});

/** `userId`'s copy on this device, closed, with one change waiting to upload. */
const leaveCopy = async (userId: string) => {
  const db = await open(userId);
  await db.powersync.execute(
    `INSERT INTO timeline_entry (id, group_id, recipient_id, kind, occurred_at, title)
     VALUES (?, ?, ?, 'note', '2027-06-09T12:00:00.000000Z', 'Fictional walk')`,
    [crypto.randomUUID(), TEST_GROUP.id, TEST_RECIPIENT.id],
  );
  await closeHandle(db);
};

/** The form as a page with another form shows it to `userId`; resolves with what /sign-out is posted. */
const show = async (userId: string | null) => {
  const posts: unknown[] = [];
  const Stub = createRoutesStub([
    {
      path: "/",
      action: () => "Answered",
      Component: ({ actionData }: { actionData?: unknown }) => (
        <>
          <Form method="post" aria-label="Terms">
            {actionData === "Answered" && <p>Answered</p>}
          </Form>
          <SignOutForm userId={userId} redirectTo={BACK} label="Sign out" busyLabel="Signing out" />
        </>
      ),
    },
    {
      path: "/sign-out",
      action: async ({ request }) => {
        const form = await request.formData();
        posts.push([form.get("userId"), form.get("redirectTo")]);
        return redirect("/signed-out");
      },
    },
    { path: "/signed-out", Component: () => <p>Signed out</p> },
  ]);
  await render(<Stub />);
  return posts;
};
const press = async (userId: string | null = TEST_USER.id) => {
  const posts = await show(userId);
  await userEvent.click(page.getByRole("button", { name: "Sign out" }));
  return posts;
};
const asks = (waiting: number | null) =>
  expect.element(page.getByRole("dialog", { name: signOutWarning(waiting).title })).toBeVisible();

describe("Sign out outside /app", () => {
  test("asks with the count of what waits on their closed copy; staying posts nothing", async () => {
    await leaveCopy(TEST_USER.id);
    keepReport(
      TEST_USER.id,
      { id: crypto.randomUUID(), message: "It froze", details: null as never, mayEmail: false },
      0,
    );
    const posts = await press();
    await asks(2);
    await userEvent.click(page.getByRole("button", { name: "Stay signed in" }));
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
    expect(posts).toEqual([]);

    await userEvent.click(page.getByRole("button", { name: "Sign out" }));
    await asks(2);
    await userEvent.click(page.getByRole("button", { name: "Sign out anyway" }));
    await expect.element(page.getByText("Signed out")).toBeVisible();
    expect(posts).toEqual([[TEST_USER.id, BACK]]);
  });

  test("a page that doesn't know who it shows asks about the copy's owner", async () => {
    await leaveCopy(TEST_USER.id);
    const posts = await press(null);
    await asks(1);
    expect(posts).toEqual([]);
  });

  test("asks about their copy when someone else's wipe of it never finished", async () => {
    await leaveCopy(TEST_USER.id);
    localStorage.setItem("caretook:sync-owner", `leaving:${TEST_USER.id}`);
    const posts = await press();
    await asks(1);
    expect(posts).toEqual([]);
  });

  test("with nobody known and no owner stored, asks about every change and file waiting", async () => {
    await leaveCopy(TEST_USER.id);
    localStorage.removeItem("caretook:sync-owner");
    await wait({
      userId: TEST_USER.id,
      id: crypto.randomUUID(),
      groupId: TEST_GROUP.id,
      mime: "application/pdf",
      file: new Uint8Array(1),
      preview: null,
      fileKey: new Uint8Array(32),
      target: { kind: "directive" },
      name: "DNR form",
    });
    const posts = await press(null);
    await asks(2);
    expect(posts).toEqual([]);
  });

  test("the page's other form sent during the count cancels the sign-out", async () => {
    const posts = await show(TEST_USER.id);
    const button = page.getByRole("button", { name: /^Sign/ });
    // Both in one task, so the count can't have come between.
    (button.element() as HTMLButtonElement).click();
    (page.getByRole("form", { name: "Terms" }).element() as HTMLFormElement).requestSubmit();
    await expect.element(page.getByText("Answered")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Sign out" })).toBeEnabled();
    expect(posts).toEqual([]);
    await expect.element(page.getByText("Signed out")).not.toBeInTheDocument();
  });

  test("posts at once over someone else's copy, which isn't theirs to be asked about", async () => {
    await leaveCopy(OTHER_USER);
    const posts = await press();
    await expect.element(page.getByText("Signed out")).toBeVisible();
    expect(posts).toEqual([[TEST_USER.id, BACK]]);
  });

  test("asks when the copy can't be counted", async () => {
    // PowerSync asks for its file again a second after each refusal.
    timerSoon(1_000);
    localStorage.setItem("caretook:sync-owner", TEST_USER.id);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(IDBFactory.prototype, "open").mockImplementation(() => {
      throw new Error("storage is blocked");
    });
    const posts = await press();
    await asks(null);
    expect(posts).toEqual([]);
  });
});

import { problemReportSendZSchema } from "@caretook/data/domain";
import { frame, problemReport } from "@caretook/data/i18n";
import { useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { SUPPORT_EMAIL } from "~/lib/app-shell/supportEmail";
import { keepReport, updateReport, waitingReports } from "~/lib/app-shell/waitingReports";
import { rpc } from "~/lib/core/rpc";
import { textOf } from "~/lib/i18n/text";
import { refusal } from "../../../../test/api";
import { renderInRouter, renderWithDevice } from "../../../../test/device";
import { TEST_GROUP, TEST_USER } from "../../../../test/fixtures";
import { getByCss } from "../../../../test/locators";
import { ErrorBoundary } from "./route";

// The /app error screen: "Report a problem" is on it, and its report holds the
// error's name and the codes of calls that failed, never a message; one sent
// offline goes from there too; with no one known, the support address; and the
// error is logged once. Made-up errors only.

const t = textOf(problemReport);
const SECRET = "a made-up message that must stay on the device";

// React and the error screen log each thrown error.
beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => undefined));
afterEach(() => void vi.restoreAllMocks());

/** What the broken screen throws: one error, however often it's rendered. */
const FAULT = new Error(SECRET);

/** A screen that throws, shown by the frame's error screen. */
function Broken(): never {
  throw FAULT;
}

/** A screen that works until its button is pressed. */
function Breakable() {
  const [broken, setBroken] = useState(false);
  return broken ? <Broken /> : <button onClick={() => setBroken(true)}>Break</button>;
}

type Sent = ReturnType<typeof problemReportSendZSchema.parse>;

/** The app's frame with a broken timeline (or a breakable planner) and a home that works, on a server that answers each report with `answer`. */
const startBroken = async (answer: () => unknown = () => ({ ok: true }), screen = "timeline") => {
  const sent: Sent[] = [];
  const device = await renderWithDevice({
    route: [
      { path: "/app/groups/:groupId/timeline", module: { default: Broken } },
      { path: "/app/groups/:groupId/planner", module: { default: Breakable } },
      { path: "/app", id: "home", module: { default: () => <h1>Home</h1> } },
    ],
    url: `/app/groups/${TEST_GROUP.id}/${screen}`,
    frame: true,
    api: {
      "problemReports.send": (input) => {
        sent.push(problemReportSendZSchema.parse(input));
        return answer();
      },
    },
  });
  return { device, sent };
};

test("a screen that throws can be reported: the report holds the error's name and a refused call's code, no message", async () => {
  const sent: Sent[] = [];
  // The settings aren't answered (`me.get`): a call that never reached the server isn't in the list below.
  await renderWithDevice({
    route: {
      id: "routes/app/groups/timeline/route",
      path: "/app/groups/:groupId/timeline",
      module: { default: Broken },
    },
    url: `/app/groups/${TEST_GROUP.id}/timeline`,
    connected: true,
    api: {
      "problemReports.send": (input) => {
        sent.push(problemReportSendZSchema.parse(input));
        return { ok: true };
      },
      "careGroup.members": () => refusal("careGroupMemberService:lastOwner"),
    },
  });
  const open = page.getByRole("button", { name: "Report a problem" });
  await expect.element(open).toBeVisible();
  await expect.element(page.getByText(SECRET)).not.toBeInTheDocument();
  await expect(rpc.careGroup.members({ groupId: TEST_GROUP.id })).rejects.toThrow();

  await userEvent.click(open);
  const sheet = page.getByRole("dialog", { name: "Report a problem" });
  await userEvent.fill(sheet.getByRole("textbox", { name: t("question") }), "The made-up screen broke");
  await userEvent.click(sheet.getByRole("button", { name: t("send") }));
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]?.details).toMatchObject({
    screen: "groups/timeline",
    sync: { state: "ok", waiting: 0 },
    errorCodes: ["Error", "careGroupMemberService:lastOwner"],
  });
  expect(JSON.stringify(sent[0])).not.toContain(SECRET);
});

test("with no one known on the device, the support address shows instead", async () => {
  await renderInRouter(<ErrorBoundary {...{ error: new Error(SECRET), params: {} }} />);
  await expect
    .element(page.getByRole("link", { name: SUPPORT_EMAIL }))
    .toHaveAttribute("href", `mailto:${SUPPORT_EMAIL}`);
  expect(page.getByRole("button").elements()).toHaveLength(0);
});

test("a report sent offline goes once when the device is back online, with the error screen still there", async () => {
  let online = false;
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
  const { sent } = await startBroken();
  await userEvent.click(page.getByRole("button", { name: "Report a problem" }));
  const sheet = page.getByRole("dialog", { name: "Report a problem" });
  await userEvent.fill(sheet.getByRole("textbox", { name: t("question") }), "The made-up screen broke");
  await userEvent.click(sheet.getByRole("button", { name: t("send") }));
  await expect.element(getByCss("[data-report-done]")).toBeVisible();
  expect(sent).toEqual([]);
  expect(waitingReports(TEST_USER.id)).toHaveLength(1);

  online = true;
  // The sender's code may still be loading: it hears a later one.
  await expect
    .poll(() => {
      window.dispatchEvent(new Event("online"));
      return waitingReports(TEST_USER.id);
    })
    .toEqual([]);
  expect(sent.map(({ message }) => message)).toEqual(["The made-up screen broke"]);
  await expect.element(getByCss("[data-report-done]")).toBeVisible();
});

/** A report waiting on the device. */
const keepWords = () => {
  const id = crypto.randomUUID();
  const details = {
    appVersion: "dev",
    screen: "unknown",
    browser: null,
    os: null,
    online: true,
    sync: { state: "ok" as const, waiting: 0 },
    errorCodes: [],
  };
  keepReport(TEST_USER.id, { id, message: "The made-up screen broke", details }, 0);
  return id;
};

test("a report refused while the error screen shows is told once the person is back, with a button that opens it", async () => {
  keepWords();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  await startBroken(() =>
    Response.json(
      { json: { defined: false, code: "BAD_REQUEST", status: 400, message: "no" }, meta: [] },
      { status: 400 },
    ),
  );
  await expect.poll(() => waitingReports(TEST_USER.id)[0]?.refused).toBe("BAD_REQUEST");

  await userEvent.click(page.getByRole("link", { name: textOf(frame)("error.back") }));
  await expect.element(page.getByRole("heading", { name: "Home" })).toBeVisible();
  // Strict: a second toast, left from the error screen, would fail this.
  await userEvent.click(getByCss("[data-report-refused]").getByRole("button", { name: t("refusedOpen") }));
  await expect
    .element(page.getByRole("dialog").getByRole("textbox", { name: t("question") }))
    .toHaveValue("The made-up screen broke");
});

test("a refused report's toast shown before a screen broke is there once after it, and its button opens the sheet", async () => {
  updateReport(TEST_USER.id, keepWords(), { refused: "BAD_REQUEST" });
  await startBroken(undefined, "planner");
  const toasts = getByCss("[data-report-refused]");
  await expect.element(toasts).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Break" }));
  await userEvent.click(page.getByRole("link", { name: textOf(frame)("error.back") }));
  await expect.element(page.getByRole("heading", { name: "Home" })).toBeVisible();
  await expect.element(toasts).toBeVisible();
  expect(toasts.elements()).toHaveLength(1);

  await userEvent.click(toasts.getByRole("button", { name: t("refusedOpen") }));
  const sheet = page.getByRole("dialog", { name: "Report a problem" });
  const box = sheet.getByRole("textbox", { name: t("question") });
  await expect.element(box).toHaveValue("The made-up screen broke");
  await userEvent.keyboard("{Escape}");
  await expect.element(sheet).not.toBeInTheDocument();
  await expect.element(toasts).not.toBeInTheDocument();

  await userEvent.click(page.getByRole("button", { name: `Account menu for ${TEST_USER.name}` }));
  await userEvent.click(page.getByRole("menuitem", { name: "Report a problem" }));
  await expect.element(box).toBeVisible();
});

test("an error is logged once, however often the screen renders again", async () => {
  const { device } = await startBroken();
  const logged = () => vi.mocked(console.error).mock.calls.filter(([first]) => first === FAULT);
  await expect.poll(logged).toHaveLength(1);
  for (const connected of [true, false, true]) {
    device.connect(connected);
    await device.settle();
  }
  expect(logged()).toHaveLength(1);
});

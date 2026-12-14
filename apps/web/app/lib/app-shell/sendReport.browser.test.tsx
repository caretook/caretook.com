import type * as SendReport from "./sendReport";

import { problemReportSendZSchema } from "@caretook/data/domain";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { forgetUserData } from "~/lib/auth/forgetUserData";
import { signOutWarning } from "~/routes/app/layout/useSignOut";
import { renderWithDevice } from "../../../test/device";
import { TEST_GROUP, TEST_USER } from "../../../test/fixtures";
import { found } from "../../../test/found";
import { PROBE } from "../../../test/probe";
import { sendReport, sendWaiting } from "./sendReport";
import { SUPPORT_EMAIL } from "./supportEmail";
import { waitingReports } from "./waitingReports";

// Problem reports from this device over a stand-in server: one written offline
// waits in storage and goes once; what a failed answer leaves waiting, and what
// it refuses; a picture never stored; two tabs; what a sign-out and another
// person delete. Made-up reports only.

const OTHER_USER = "6a1f0c2e-7b3d-4e5f-8a9b-0c1d2e3f4a5b";
const PICTURE = btoa("a made-up picture");

let online = true;

beforeEach(() => {
  online = true;
  Object.defineProperty(navigator, "onLine", { configurable: true, get: () => online });
  localStorage.clear();
});

afterEach(() => {
  delete (navigator as { onLine?: boolean }).onLine;
  localStorage.clear();
});

const aReport = (message = "The made-up button does nothing") => ({
  id: crypto.randomUUID(),
  message,
  details: {
    appVersion: "dev",
    screen: "groups/timeline",
    browser: "Chrome",
    os: null,
    online: true,
    sync: { state: "ok" as const, waiting: 0 },
    errorCodes: [],
  },
});

/** An error as oRPC sends one. */
const failure = (status: number, code: string) =>
  Response.json({ json: { defined: false, code, status, message: code }, meta: [] }, { status });

/** The app open on a stand-in server, which answers each report with `server.answer`, and takes it with none. */
const start = async () => {
  const server: { answer?: () => unknown } = {};
  const sent: { id: string; attempt: number; message: string; picture?: string }[] = [];
  const device = await renderWithDevice({
    route: PROBE,
    url: `/app/groups/${TEST_GROUP.id}/timeline`,
    frame: true,
    api: {
      "problemReports.send": (input) => {
        sent.push(problemReportSendZSchema.parse(input));
        return server.answer ? server.answer() : { ok: true };
      },
    },
  });
  return { device, server, sent };
};

const kept = (userId: string = TEST_USER.id) =>
  waitingReports(userId).map(({ id, message, refused }) => ({ id, message, refused }));
const stored = () => JSON.stringify({ ...localStorage });

describe("a problem report", () => {
  test("written offline waits on the device; back online it goes once and the entry is gone", async () => {
    const { sent } = await start();
    const report = aReport();
    online = false;
    expect(await sendReport(TEST_USER.id, report)).toBe("waiting");
    expect(sent).toEqual([]);
    expect(kept()).toEqual([{ id: report.id, message: report.message, refused: undefined }]);

    online = true;
    // The frame's sender hears it, perhaps twice.
    await expect
      .poll(() => {
        window.dispatchEvent(new Event("online"));
        return kept();
      })
      .toEqual([]);
    await sendWaiting(TEST_USER.id);
    expect(sent).toEqual([{ ...report, attempt: 1 }]);
  });

  test.for([
    ["no connection", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["a 401", () => failure(401, "UNAUTHORIZED")],
    ["a 429", () => failure(429, "TOO_MANY_REQUESTS")],
    ["a 500", () => failure(500, "INTERNAL_SERVER_ERROR")],
  ] as const)("%s leaves it waiting; the next run sends it as a later try", async ([, answer]) => {
    const { sent, server } = await start();
    server.answer = answer;
    const report = aReport();
    expect(await sendReport(TEST_USER.id, report)).toBe("waiting");
    expect(kept()).toEqual([{ id: report.id, message: report.message, refused: undefined }]);

    delete server.answer;
    await sendWaiting(TEST_USER.id);
    expect(sent.map(({ id, attempt }) => [id, attempt])).toEqual([
      [report.id, 1],
      [report.id, 2],
    ]);
    expect(kept()).toEqual([]);
  });

  test("a 400 refuses it: its words stay, no run sends it again, and the app says so as it opens", async () => {
    const first = await start();
    first.server.answer = () => failure(400, "BAD_REQUEST");
    const report = aReport();
    expect(await sendReport(TEST_USER.id, report)).toBe("refused");
    await first.device.screen.unmount();

    const { sent } = await start();
    const notice = await found(() => document.querySelector("[data-report-refused]"));
    expect(notice.textContent).toContain(SUPPORT_EMAIL);
    expect(notice.textContent).not.toContain(report.message);
    await sendWaiting(TEST_USER.id);
    expect(sent).toEqual([]);
    expect(kept()).toEqual([{ id: report.id, message: report.message, refused: "BAD_REQUEST" }]);
  });

  test("with a picture is never stored, whatever the answer; each try is a later one, without it too", async () => {
    const { sent, server } = await start();
    const { id, ...words } = aReport();
    const report = { id, ...words, picture: PICTURE };
    const answers = [
      [() => failure(500, "INTERNAL_SERVER_ERROR"), "unreachable"],
      [() => failure(401, "UNAUTHORIZED"), "unreachable"],
      [() => failure(400, "BAD_REQUEST"), "refused"],
    ] as const;
    online = false;
    expect(await sendReport(TEST_USER.id, report)).toBe("unreachable");
    online = true;
    for (const [answer, outcome] of answers) {
      server.answer = () => {
        expect(stored()).not.toContain(id);
        return answer();
      };
      expect(await sendReport(TEST_USER.id, report)).toBe(outcome);
      expect(stored()).not.toContain(id);
    }
    delete server.answer;
    // The picture removed: the server must take this try over the ones before it.
    expect(await sendReport(TEST_USER.id, { id, ...words })).toBe("sent");
    expect(sent.map(({ attempt, picture }) => [attempt, picture])).toEqual([
      [1, PICTURE],
      [2, PICTURE],
      [3, PICTURE],
      [4, undefined],
    ]);
  });

  test("two at once from two tabs: both are kept, and both tabs' runs send each once", async () => {
    const { sent } = await start();
    const other = (await import(
      /* @vite-ignore */ new URL("./sendReport.ts?tab=2", import.meta.url).href
    )) as typeof SendReport;
    expect(other.sendReport).not.toBe(sendReport);
    const reports = [aReport("The first made-up problem"), aReport("The second made-up problem")] as const;
    online = false;
    await Promise.all([sendReport(TEST_USER.id, reports[0]), other.sendReport(TEST_USER.id, reports[1])]);
    expect(kept()).toHaveLength(2);

    online = true;
    await Promise.all([sendWaiting(TEST_USER.id), other.sendWaiting(TEST_USER.id)]);
    expect(sent.map(({ message }) => message).sort()).toEqual(reports.map(({ message }) => message));
    expect(kept()).toEqual([]);
  });

  test("a sign-out deletes them, its send under way too; a kept session spares only the owner's", async () => {
    const { server } = await start();
    online = false;
    const report = aReport();
    await sendReport(TEST_USER.id, report);
    await sendReport(OTHER_USER, aReport("Another person's made-up problem"));

    await forgetUserData({ keepPending: { of: TEST_USER.id } });
    expect(kept()).toHaveLength(1);
    expect(kept(OTHER_USER)).toEqual([]);

    online = true;
    server.answer = async () => {
      await forgetUserData();
      return failure(400, "BAD_REQUEST");
    };
    await sendWaiting(TEST_USER.id);
    expect(stored()).not.toContain(report.id);
  });

  test("sign out with one waiting asks first, counting it", async () => {
    await start();
    online = false;
    await sendReport(TEST_USER.id, aReport());
    await userEvent.click(page.getByRole("button", { name: `Account menu for ${TEST_USER.name}` }));
    await userEvent.click(page.getByRole("menuitem", { name: "Sign out", exact: true }));
    const dialog = await found(() => document.querySelector("dialog[open]"));
    expect(dialog.textContent).toContain(signOutWarning(1).title);
  });
});

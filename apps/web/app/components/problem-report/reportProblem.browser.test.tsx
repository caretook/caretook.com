import type { DeviceOptions } from "../../../test/device";

import { problemReportSendZSchema } from "@caretook/data/domain";
import { common, problemReport } from "@caretook/data/i18n";
import { afterEach, beforeEach, describe, expect, onTestFinished, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { APP_VERSION_META } from "~/lib/app-shell/appVersion";
import { discardReport, keepReport, updateReport, waitingReports } from "~/lib/app-shell/waitingReports";
import { textOf } from "~/lib/i18n/text";
import { renderWithDevice } from "../../../test/device";
import { TEST_GROUP, TEST_RECIPIENT, TEST_USER } from "../../../test/fixtures";
import { found } from "../../../test/found";
import { getByCss } from "../../../test/locators";
import { PROBE } from "../../../test/probe";

// "Report a problem" from the account menu: the sheet, the details it shows and
// sends, what it says once sent, waiting or not gone, and a refused report
// opened again. How a report waits and is tried: sendReport.browser.test.tsx.
// Made-up reports only.

const t = textOf(problemReport);
const WORDS = "The made-up button does nothing";
/** The probe as the timeline's route, so the screen has its name. */
const SCREEN = { ...PROBE, id: "routes/app/groups/timeline/route" };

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

const refusal = () =>
  Response.json(
    { json: { defined: false, code: "BAD_REQUEST", status: 400, message: "no" }, meta: [] },
    { status: 400 },
  );

/** The app open on a stand-in server, which answers each report with `server.answer`, and takes it with none. */
const start = async (options: DeviceOptions = {}) => {
  const server: { answer?: () => unknown } = {};
  const sent: ReturnType<typeof problemReportSendZSchema.parse>[] = [];
  const device = await renderWithDevice({
    route: SCREEN,
    url: `/app/groups/${TEST_GROUP.id}/timeline`,
    frame: true,
    api: {
      "problemReports.send": (input) => {
        sent.push(problemReportSendZSchema.parse(input));
        return server.answer ? server.answer() : { ok: true };
      },
    },
    ...options,
  });
  return { device, server, sent };
};

const sheet = () => page.getByRole("dialog", { name: "Report a problem" });
const box = () => sheet().getByRole("textbox", { name: t("question") });
const detail = (name: string) => getByCss(`[data-report-detail="${name}"]`);
const done = () => getByCss("[data-report-done] p");
const failed = (outcome: string) => getByCss(`[data-report-failed="${outcome}"]`);
const kept = () => waitingReports(TEST_USER.id).map(({ message, refused }) => [message, refused]);

const openSheet = async () => {
  await userEvent.click(page.getByRole("button", { name: `Account menu for ${TEST_USER.name}` }));
  await userEvent.click(page.getByRole("menuitem", { name: "Report a problem" }));
  await expect.element(box()).toBeVisible();
};
const send = () => userEvent.click(sheet().getByRole("button", { name: t("send") }));
const mayEmail = () => sheet().getByRole("checkbox", { name: t("mayEmail") });

/** A report the server refused earlier, on the device. */
const keepRefused = (message: string, mayEmail = false) => {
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
  keepReport(TEST_USER.id, { id, message, details, mayEmail }, 1);
  updateReport(TEST_USER.id, id, { refused: "BAD_REQUEST" });
  return id;
};

describe("report a problem", () => {
  test.each(["viewer", "easy_viewer"] as const)("is in the account menu for %s", async (role) => {
    await start({ role });
    await openSheet();
  });

  test("sends exactly the details it shows, with no id from the page's address, and says thanks", async () => {
    const meta = document.createElement("meta");
    meta.name = APP_VERSION_META;
    meta.content = "abc1234";
    document.head.append(meta);
    onTestFinished(() => meta.remove());
    const { sent } = await start({ connected: true });
    await openSheet();
    await send();
    await expect.element(box()).toHaveAttribute("aria-invalid", "true");
    expect(sent).toEqual([]);

    const shown = await found(() => document.querySelector("[data-report-sheet] dl"));
    await userEvent.fill(box(), WORDS);
    await send();
    await expect.element(done()).toHaveTextContent(t("sent"));
    const [report, ...more] = sent;
    expect(more).toEqual([]);
    expect(report).toMatchObject({
      message: WORDS,
      mayEmail: false,
      attempt: 1,
      details: { appVersion: "abc1234", screen: "groups/timeline" },
    });
    expect(report?.details.sync).toEqual({ state: "ok", waiting: 0 });
    const { screen, browser, os } = report?.details ?? {};
    const rows = [...shown.querySelectorAll("dd")].map((el) => [el.dataset.reportDetail, el.textContent]);
    expect(rows).toEqual([
      ["appVersion", "abc1234"],
      ["screen", screen],
      ["browser", browser ?? t("details.unknown")],
      ["os", os ?? t("details.unknown")],
      ["online", t("details.yes")],
      ["sync", t("details.syncWaiting", { state: t("details.state.ok"), count: 0 })],
      ["errorCodes", t("details.none")],
    ]);
    expect(JSON.stringify(report?.details)).not.toContain(TEST_GROUP.id);

    // Sent: nothing is lost by closing, so it doesn't ask.
    await userEvent.click(sheet().getByRole("button", { name: textOf(common)("actions.done") }));
    await expect.element(sheet()).not.toBeInTheDocument();
  });

  test("offline with a change waiting: the details count it, and the report waits too", async () => {
    const { device, sent } = await start();
    await device.db.powersync.execute(
      `INSERT INTO timeline_entry (id, group_id, recipient_id, kind, occurred_at, title)
       VALUES (?, ?, ?, 'note', '2027-06-09T12:00:00.000000Z', 'Fictional note')`,
      [crypto.randomUUID(), TEST_GROUP.id, TEST_RECIPIENT.id],
    );
    await device.settle();
    online = false;
    await openSheet();
    await expect.element(mayEmail()).not.toBeChecked();
    await userEvent.click(mayEmail());
    await expect
      .element(detail("sync"))
      .toHaveTextContent(t("details.syncWaiting", { state: t("details.state.offline"), count: 1 }));
    await expect.element(detail("online")).toHaveTextContent(t("details.no"));
    await userEvent.fill(box(), WORDS);
    await send();
    await expect.element(done()).toHaveTextContent(t("waiting"));
    expect(sent).toEqual([]);
    expect(kept()).toEqual([[WORDS, undefined]]);
    // The tick waits with the words.
    expect(waitingReports(TEST_USER.id).map((r) => r.mayEmail)).toEqual([true]);
  });

  test("closing with words typed asks first", async () => {
    await start();
    await openSheet();
    await userEvent.fill(box(), WORDS);
    await userEvent.keyboard("{Escape}");
    const asked = await found(() => document.querySelector("dialog[open]"));
    await userEvent.click(
      page.elementLocator(asked).getByRole("button", { name: textOf(common)("kit.keepEditing") }),
    );
    await expect.element(box()).toHaveValue(WORDS);
  });

  test("kept words another tab already sent: the words stay, and go again as a new report", async () => {
    const { sent, server } = await start();
    await openSheet();
    await userEvent.fill(box(), WORDS);
    server.answer = () => {
      // The other tab's copy of this report went: its entry is gone when this try fails.
      for (const { id } of waitingReports(TEST_USER.id)) discardReport(TEST_USER.id, id);
      throw new TypeError("Failed to fetch");
    };
    await send();
    await expect.element(failed("unreachable")).toBeVisible();
    await expect.element(box()).toHaveValue(WORDS);

    delete server.answer;
    await userEvent.fill(box(), `${WORDS}, still`);
    await send();
    await expect.element(done()).toBeVisible();
    expect(sent.map(({ message }) => message)).toEqual([WORDS, `${WORDS}, still`]);
    expect(sent[1]?.id).not.toBe(sent[0]?.id);
  });
});

describe("a refused report", () => {
  test("opens from its toast with its words; refused again only the newest words stay; sent, none do", async () => {
    const old = keepRefused(WORDS);
    const { sent, server } = await start();
    await userEvent.click(getByCss("[data-report-refused]").getByRole("button", { name: t("refusedOpen") }));
    await expect.element(box()).toHaveValue(WORDS);

    server.answer = refusal;
    await userEvent.fill(box(), `${WORDS}, still`);
    await send();
    await expect.element(failed("refused")).toBeVisible();
    await expect.element(box()).toHaveValue(`${WORDS}, still`);
    expect(kept()).toEqual([[`${WORDS}, still`, "BAD_REQUEST"]]);

    delete server.answer;
    await send();
    await expect.element(done()).toBeVisible();
    expect(kept()).toEqual([]);
    expect(new Set([old, ...sent.map(({ id }) => id)]).size).toBe(3);
  });

  test("opens with the email tick it was kept with, and sends it", async () => {
    keepRefused(WORDS, true);
    const { sent } = await start();
    await userEvent.click(getByCss("[data-report-refused]").getByRole("button", { name: t("refusedOpen") }));
    await expect.element(mayEmail()).toBeChecked();
    await send();
    await expect.element(done()).toBeVisible();
    expect(sent.map((r) => [r.message, r.mayEmail])).toEqual([[WORDS, true]]);
  });

  test("opened from the menu takes its toast away; discarded, after asking, it's gone", async () => {
    keepRefused(WORDS);
    await start();
    await expect.element(getByCss("[data-report-refused]")).toBeVisible();
    await openSheet();
    await expect.element(getByCss("[data-report-refused]")).not.toBeInTheDocument();
    const discard = { name: textOf(common)("kit.discard") };
    await userEvent.click(getByCss("[data-report-again]").getByRole("button", discard));
    const asked = await found(() => document.querySelector("dialog[open]"));
    expect(kept()).toHaveLength(1);
    await userEvent.click(page.elementLocator(asked).getByRole("button", discard));
    await expect.element(sheet()).not.toBeInTheDocument();
    expect(kept()).toEqual([]);
  });
});

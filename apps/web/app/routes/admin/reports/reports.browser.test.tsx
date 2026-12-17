import type { ProblemReportStatus } from "@caretook/data/domain";
import type { LoaderArgs } from "../../../../test/device";
import type { ReportApi } from "../report/reportData";
import type { ReportsApi } from "./reportsData";

import { ORPCError } from "@orpc/client";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { apiCalls } from "../../../../test/api";
import { drawnJpeg } from "../../app/groups/profile/documentsWorld";
import { openAdmin, postedForms } from "../adminWorld";
import { loadReport, reportAction } from "../report/reportData";
import * as report from "../report/route";
import { loadReports } from "./reportsData";
import * as reports from "./route";

// /admin/reports and /admin/reports/:reportId over stubbed `admin.problemReports`
// answers, since the routes' server loaders need a staff session: the list by
// status, a report with its picture only on request, its status, and a
// message that looks like HTML. Reports are made up and hold no health detail.

type Row = Awaited<ReturnType<ReportsApi["list"]>>["reports"][number];

const sender = {
  id: "5a7d0c00-0000-4000-8000-0000000000a1",
  name: "Robin Lindqvist",
  email: "robin@example.com",
};
/** How the server sends a sender who didn't say they may be emailed. */
const maskedSender = { id: sender.id, name: "Robin Lindqvist", email: "r•••@e•••.com" };
const row = (id: string, status: ProblemReportStatus, hasPicture = false, mayEmail = true): Row => ({
  id,
  sender: mayEmail ? sender : maskedSender,
  mayEmail,
  hasPicture,
  status,
  createdAt: "2026-12-10T10:00:00.000Z",
  updatedAt: "2026-12-10T10:00:00.000Z",
  closedAt: status === "done" ? "2026-12-11T10:00:00.000Z" : null,
});

const NEW_WITH_PICTURE = "5a7d0c00-0000-4000-8000-00000000b001";
const NEW_PLAIN = "5a7d0c00-0000-4000-8000-00000000b002";
const LOOKING = "5a7d0c00-0000-4000-8000-00000000b003";
const DONE = "5a7d0c00-0000-4000-8000-00000000b004";
const NO_EMAIL = "5a7d0c00-0000-4000-8000-00000000b005";
const STORED: Row[] = [
  row(NO_EMAIL, "looking", false, false),
  row(NEW_WITH_PICTURE, "new", true),
  row(NEW_PLAIN, "new"),
  row(LOOKING, "looking"),
  row(DONE, "done"),
];
const DETAILS = {
  appVersion: "abc1234",
  screen: "groups/timeline",
  browser: "Firefox",
  os: "Android",
  online: false,
  sync: { state: "failing" as const, waiting: 2 },
  errorCodes: ["TypeError", "timelineEntryService:invalid"],
};
const WORDS = "The save button froze.\nTwice.";

/** A drawn JPEG, as the base64 the API answers. */
const drawnPicture = async () => btoa(String.fromCharCode(...(await drawnJpeg())));

type Answers = {
  message?: string;
  picture?: string;
  /** Refuse this status. */
  refuse?: ProblemReportStatus;
};

/** The staff API over `STORED`, recording every call; a status change sticks. */
const staffApi = ({ message = WORDS, picture = "", refuse }: Answers) => {
  let stored = [...STORED];
  const calls = apiCalls();
  const handlers = calls.record({
    list: (input) => {
      const { status, page } = input as { status: ProblemReportStatus; page: number };
      const matches = stored.filter((r) => r.status === status);
      return { count: matches.length, page, pageSize: 50, reports: matches.map((r) => ({ ...r, message })) };
    },
    open: (input) => {
      const found = stored.find((r) => r.id === (input as { id: string }).id)!;
      return { ...found, message, details: DETAILS };
    },
    picture: () => ({ picture }),
    setStatus: (input) => {
      const { id, status } = input as { id: string; status: ProblemReportStatus };
      if (status === refuse) throw new ORPCError("NOT_FOUND", { message: "Not found" });
      stored = stored.map((r) => (r.id === id ? { ...r, status } : r));
      return { id, status, closedAt: null };
    },
  });
  const call = (name: string) => async (input: unknown) => (await handlers[name]?.(input)) as never;
  const api: ReportsApi & ReportApi = {
    list: call("list"),
    open: call("open"),
    picture: call("picture"),
    setStatus: call("setStatus"),
  };
  return { api, of: (name: string) => calls.of(name) };
};

const open = (url: string, answers: Answers = {}) => {
  const { api, of } = staffApi(answers);
  let current = "";
  const posted = postedForms((form) => reportAction(form, current, api));
  const device = openAdmin({
    routes: [
      {
        path: "/admin/reports",
        module: reports,
        loaderData: ({ url }: LoaderArgs) => loadReports(url, api),
      },
      {
        path: "/admin/reports/:reportId",
        module: report,
        loaderData: ({ params }: LoaderArgs) => {
          current = params.reportId ?? "";
          return loadReport(current, api);
        },
        actionResult: posted.actionResult,
      },
    ],
    url,
  });
  return { device, of, posts: posted.posts };
};

describe("/admin/reports", () => {
  it("lists the new reports first, and each status's own, with no words even if the answer holds them", async () => {
    const { device, of } = open("/admin/reports");
    const { screen } = await device;
    const list = screen.getByRole("list", { name: "Reports" });
    await expect.element(list).toBeVisible();
    expect(list.getByRole("listitem").elements()).toHaveLength(2);
    await expect.element(screen.getByText("Has a picture")).toBeVisible();
    expect(screen.getByText("The save button froze").query()).toBeNull();
    expect(of("list")).toEqual([{ status: "new", page: 1 }]);

    await userEvent.click(screen.getByRole("link", { name: "Done" }));
    await expect.poll(() => of("list").at(-1)).toEqual({ status: "done", page: 1 });
    await expect
      .poll(() => screen.getByRole("list", { name: "Reports" }).getByRole("listitem").elements().length)
      .toBe(1);
    expect(screen.getByText("Has a picture").query()).toBeNull();
    // Reading the list opens no report.
    expect(of("open")).toEqual([]);
  });

  it("opens a report from its row", async () => {
    const { device } = open("/admin/reports");
    const { screen } = await device;
    await userEvent.click(screen.getByRole("link", { name: /Robin Lindqvist/ }).first());
    await expect.element(screen.getByRole("heading", { name: "Problem report" })).toBeVisible();
  });
});

describe("/admin/reports/:reportId", () => {
  it("shows the words and details, and the picture only once it is asked for", async () => {
    const picture = await drawnPicture();
    const { device, of } = open(`/admin/reports/${NEW_WITH_PICTURE}`, { picture });
    const { screen } = await device;
    await expect.element(screen.getByText(/The save button froze/)).toBeVisible();
    await expect.element(screen.getByText("abc1234")).toBeVisible();
    await expect.element(screen.getByText("TypeError, timelineEntryService:invalid")).toBeVisible();
    await expect
      .element(screen.getByRole("link", { name: "robin@example.com" }))
      .toHaveAttribute("href", "mailto:robin@example.com");
    expect(screen.getByRole("img").query()).toBeNull();
    expect(of("picture")).toEqual([]);

    await userEvent.click(screen.getByRole("button", { name: "Show picture" }));
    const shown = screen.getByRole("img");
    await expect.element(shown).toBeVisible();
    // Drawn, not a broken picture.
    await expect.poll(() => (shown.element() as HTMLImageElement).naturalWidth).toBeGreaterThan(0);
    expect(of("picture")).toEqual([{ id: NEW_WITH_PICTURE }]);
    // Asking for the picture opens the report no second time.
    expect(of("open")).toHaveLength(1);
  });

  it("shows a sender who didn't say they may be emailed as sent, masked, with no mailto", async () => {
    const { device } = open(`/admin/reports/${NO_EMAIL}`);
    const { screen } = await device;
    await expect.element(screen.getByText(/The save button froze/)).toBeVisible();
    await expect.element(screen.getByText(maskedSender.email, { exact: false })).toBeVisible();
    expect(document.querySelector("a[href^='mailto:']")).toBeNull();
    expect(document.querySelector("[data-report-may-email]")?.getAttribute("data-report-may-email")).toBe(
      "no",
    );
    // The sender's account page stays the way to them.
    await expect
      .element(screen.getByRole("link", { name: maskedSender.name }))
      .toHaveAttribute("href", expect.stringContaining(sender.id) as string);
  });

  it("offers no picture when the report has none", async () => {
    const { device } = open(`/admin/reports/${NEW_PLAIN}`);
    await expect.element((await device).screen.getByText(/The save button froze/)).toBeVisible();
    expect((await device).screen.getByRole("button", { name: "Show picture" }).query()).toBeNull();
  });

  it("marks it done: posts the status and shows it", async () => {
    const { device, of, posts } = open(`/admin/reports/${NEW_PLAIN}`);
    const { screen } = await device;
    await expect.element(screen.getByRole("radio", { name: "New" })).toBeChecked();
    await userEvent.click(screen.getByRole("radio", { name: "Done" }));
    await expect.element(screen.getByRole("radio", { name: "Done" })).toBeChecked();
    expect(of("setStatus")).toEqual([{ id: NEW_PLAIN, status: "done" }]);
    expect(posts).toEqual([{ intent: "setStatus", status: "done" }]);
    // The post does not open the report again.
    expect(of("open")).toHaveLength(1);
  });

  it("keeps showing the last status saved when the next is refused", async () => {
    const { device } = open(`/admin/reports/${NEW_PLAIN}`, { refuse: "looking" });
    const { screen } = await device;
    await userEvent.click(screen.getByRole("radio", { name: "Done" }));
    await expect.element(screen.getByRole("radio", { name: "Done" })).toBeChecked();
    await userEvent.click(screen.getByRole("radio", { name: "Looking" }));
    await expect.element(screen.getByRole("alert")).toBeVisible();
    await expect.element(screen.getByRole("radio", { name: "Done" })).toBeChecked();
  });

  it("shows a message that looks like HTML as text", async () => {
    const html = `<img src=x onerror="alert(1)"><b>bold</b>\nsecond line`;
    const { device } = open(`/admin/reports/${NEW_PLAIN}`, { message: html });
    await device;
    const words = document.querySelector("[data-report-message]")!;
    await expect.poll(() => words.textContent).toBe(html);
    expect(words.children).toHaveLength(0);
  });
});

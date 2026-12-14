import type { ProblemReportStatus } from "@caretook/data/domain";
import type { LoaderArgs } from "../../../../test/device";
import type { ReportApi } from "../report/reportData";
import type { ReportsApi } from "./reportsData";

import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { apiCalls } from "../../../../test/api";
import { openAdmin, postedForms } from "../adminWorld";
import { loadReport, reportAction } from "../report/reportData";
import * as report from "../report/route";
import { loadReports } from "./reportsData";
import * as reports from "./route";

// /admin/reports and /admin/reports/:reportId over stubbed `admin.problemReports`
// answers, since the routes' server loaders need a staff session: the list by
// status, a report with its picture only on request, its status, and a
// message that looks like HTML. Reports are made up and hold no health detail.

type Row = {
  id: string;
  sender: { id: string; name: string; email: string };
  hasPicture: boolean;
  status: ProblemReportStatus;
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
};

const sender = {
  id: "5a7d0c00-0000-4000-8000-0000000000a1",
  name: "Robin Lindqvist",
  email: "robin@example.com",
};
const row = (id: string, status: ProblemReportStatus, hasPicture = false): Row => ({
  id,
  sender,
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
const STORED: Row[] = [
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
const PICTURE = "/9j/4AAQSkZJRg==";

/** The staff API over `STORED`, recording every call; a status change sticks. */
const staffApi = (messages: Record<string, string> = {}) => {
  let stored = [...STORED];
  const calls = apiCalls();
  const handlers = calls.record({
    list: (input) => {
      const { status, page } = input as { status: ProblemReportStatus; page: number };
      const matches = stored.filter((r) => r.status === status);
      return { count: matches.length, page, pageSize: 50, reports: matches };
    },
    open: (input) => {
      const found = stored.find((r) => r.id === (input as { id: string }).id)!;
      return { ...found, message: messages[found.id] ?? "The save button froze.\nTwice.", details: DETAILS };
    },
    picture: () => ({ picture: PICTURE }),
    setStatus: (input) => {
      const { id, status } = input as { id: string; status: ProblemReportStatus };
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

const open = (url: string, messages?: Record<string, string>) => {
  const { api, of } = staffApi(messages);
  let current = "";
  const posted = postedForms((form) => reportAction(form, form.get("id")?.toString() ?? current, api));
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
  it("lists the new reports first, and each status's own, with who sent them and no words", async () => {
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
    const { device, of } = open(`/admin/reports/${NEW_WITH_PICTURE}`);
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
    await expect
      .element(screen.getByRole("img", { name: "What the sender attached" }))
      .toHaveAttribute("src", `data:image/jpeg;base64,${PICTURE}`);
    expect(of("picture")).toEqual([{ id: NEW_WITH_PICTURE }]);
    // Asking for the picture opens the report no second time.
    expect(of("open")).toHaveLength(1);
  });

  it("offers no picture when the report has none", async () => {
    const { device } = open(`/admin/reports/${NEW_PLAIN}`);
    await expect.element((await device).screen.getByText(/The save button froze/)).toBeVisible();
    expect((await device).screen.getByRole("button", { name: "Show picture" }).query()).toBeNull();
  });

  it("marks it done: posts the status and shows it", async () => {
    const { device, of, posts } = open(`/admin/reports/${NEW_PLAIN}`);
    const { screen } = await device;
    const group = screen.getByRole("group", { name: "Status" });
    await expect.element(group.getByRole("button", { name: "New" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(group.getByRole("button", { name: "Done" }));
    await expect.element(group.getByRole("button", { name: "Done" })).toHaveAttribute("aria-pressed", "true");
    await expect.element(group.getByRole("button", { name: "New" })).toHaveAttribute("aria-pressed", "false");
    expect(of("setStatus")).toEqual([{ id: NEW_PLAIN, status: "done" }]);
    expect(posts).toEqual([{ intent: "setStatus", status: "done" }]);
    // The post does not open the report again.
    expect(of("open")).toHaveLength(1);
  });

  it("shows a message that looks like HTML as text", async () => {
    const html = `<img src=x onerror="alert(1)"><b>bold</b>\nsecond line`;
    const { device } = open(`/admin/reports/${NEW_PLAIN}`, { [NEW_PLAIN]: html });
    await device;
    const words = document.querySelector("[data-report-message]")!;
    await expect.poll(() => words.textContent).toBe(html);
    expect(words.children).toHaveLength(0);
  });
});

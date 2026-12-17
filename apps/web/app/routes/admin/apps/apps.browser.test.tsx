import type { ApiOutputs } from "~/lib/core/rpc";

import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { openAdmin, postedForms } from "../adminWorld";
import * as app from "../app/route";
import * as apps from "./route";

// /admin/apps and one app's page, on loader data: the list gains an app
// after create and its secret shows once; rotating shows a new one; support
// reads without controls; the service's refusals (an unknown admin email, an
// SVG logo) show as it words them. What the server does (the secret, the
// audit entries, who may) is packages/api/src/admin/appsAdmin.int.test.ts's.

type AppDto = ApiOutputs["admin"]["app"]["list"][number];

let n = 0;
const appDto = (v: Partial<AppDto> = {}): AppDto => ({
  id: `5a7d0c00-0000-4000-8000-0000000a00${String(++n).padStart(2, "0")}`,
  clientId: "client-harbor-notes",
  slug: "harbor-notes",
  name: "Harbor Notes",
  homeUrl: "https://harbor-notes.example.com",
  hasLogo: false,
  logoType: null,
  termsUrl: "https://harbor-notes.example.com/terms",
  privacyUrl: "https://harbor-notes.example.com/privacy",
  termsVersion: 1,
  disabledAt: null,
  createdAt: "2026-11-10T17:30:00.000Z",
  updatedAt: "2026-11-10T17:30:00.000Z",
  ...v,
});

const pageData = (a: AppDto, canManage = true) => ({
  app: a,
  redirectUris: ["https://harbor-notes.example.com/callback"],
  admins: [{ id: "5a7d0c00-0000-4000-8000-0000000b0001", name: "Sam Ortiz", email: "sam@example.com" }],
  canManage,
});

const openApp = (a: AppDto, extra: { staff?: "admin" | "support"; actionResult?: unknown } = {}) =>
  openAdmin({
    staff: extra.staff,
    routes: {
      path: "/admin/apps/:appId",
      module: app,
      loaderData: pageData(a, extra.staff !== "support"),
      actionResult: extra.actionResult as never,
    },
    url: `/admin/apps/${a.id}`,
  });

describe("/admin/apps", () => {
  test("create shows the client id and secret once, and the list gains the app", async () => {
    let list: AppDto[] = [];
    const made = appDto();
    const posted = postedForms(() => {
      list = [made];
      return {
        ok: true,
        message: "Harbor Notes is registered.",
        secret: { clientId: made.clientId, clientSecret: "s3cret-value-once" },
      };
    });
    await openAdmin({
      routes: {
        path: "/admin/apps",
        module: apps,
        loaderData: () => ({ apps: list, canManage: true }),
        actionResult: posted.actionResult,
      },
      url: "/admin/apps",
    });
    await expect.element(page.getByText("No apps yet.")).toBeVisible();
    await userEvent.fill(page.getByLabelText("Name"), "Harbor Notes");
    await userEvent.fill(page.getByLabelText("Slug"), "harbor-notes");
    await userEvent.fill(page.getByLabelText("Home address"), "https://harbor-notes.example.com");
    await userEvent.fill(page.getByLabelText("Terms link"), "https://harbor-notes.example.com/terms");
    await userEvent.fill(page.getByLabelText("Privacy link"), "https://harbor-notes.example.com/privacy");
    await userEvent.fill(
      page.getByLabelText("Redirect addresses"),
      "https://harbor-notes.example.com/callback\nhttps://harbor-notes.example.com/other",
    );
    await userEvent.fill(page.getByLabelText("Reason"), "New partner");
    await userEvent.click(page.getByRole("button", { name: "Register app" }));
    await expect.element(page.getByText("s3cret-value-once")).toBeVisible();
    await expect.element(page.getByText(/won't show again/)).toBeVisible();
    expect(posted.posts[0]).toMatchObject({
      slug: "harbor-notes",
      redirectUris: "https://harbor-notes.example.com/callback\nhttps://harbor-notes.example.com/other",
      reason: "New partner",
    });
    await expect
      .element(page.getByRole("link", { name: "Harbor Notes" }))
      .toHaveAttribute("href", `/admin/apps/${made.id}`);
    expect(document.querySelector('[data-app="harbor-notes"]')?.getAttribute("data-state")).toBe("on");
  });

  test("support reads the list without the register form", async () => {
    await openAdmin({
      staff: "support",
      routes: {
        path: "/admin/apps",
        module: apps,
        loaderData: { apps: [appDto({ disabledAt: "2026-11-11T00:00:00.000Z" })], canManage: false },
      },
      url: "/admin/apps",
    });
    await expect.element(page.getByRole("link", { name: "Harbor Notes" })).toBeVisible();
    expect(document.querySelector('[data-app="harbor-notes"]')?.getAttribute("data-state")).toBe("off");
    expect(document.querySelector("form")).toBeNull();
  });
});

describe("/admin/apps/:appId", () => {
  test("rotating posts the reason and shows the new secret", async () => {
    const a = appDto();
    const posted = postedForms(() => ({
      ok: true,
      intent: "rotate",
      message: "The secret is replaced. The old one no longer works.",
      secret: { clientId: a.clientId, clientSecret: "rotated-secret-value" },
    }));
    await openApp(a, { actionResult: posted.actionResult });
    await userEvent.fill(
      page.getByRole("region", { name: "Secret" }).getByLabelText("Reason"),
      "Leaked in a log",
    );
    await userEvent.click(page.getByRole("button", { name: "Rotate secret" }));
    await expect.element(page.getByText("rotated-secret-value")).toBeVisible();
    expect(posted.posts).toEqual([{ intent: "rotate", clientId: a.clientId, reason: "Leaked in a log" }]);
  });

  test("support sees the app without edit, rotate or turn-off controls", async () => {
    await openApp(appDto(), { staff: "support" });
    await expect.element(page.getByRole("heading", { name: "Harbor Notes" })).toBeVisible();
    await expect.element(page.getByText("sam@example.com")).toBeVisible();
    expect(document.querySelector("form")).toBeNull();
    expect(page.getByRole("button", { name: "Rotate secret" }).elements()).toHaveLength(0);
    expect(page.getByRole("button", { name: "Turn off" }).elements()).toHaveLength(0);
  });

  test("a refused admin email shows the service's message", async () => {
    await openApp(appDto(), {
      actionResult: { ok: false, intent: "admins", error: "No account has nobody@example.com.", issues: [] },
    });
    await userEvent.fill(page.getByLabelText("Admin emails"), "nobody@example.com");
    await userEvent.fill(
      page.getByRole("region", { name: "Admins" }).getByLabelText("Reason"),
      "Name the admin",
    );
    await userEvent.click(page.getByRole("button", { name: "Save admins" }));
    await expect.element(page.getByText("No account has nobody@example.com.")).toBeVisible();
  });

  test("an SVG logo shows the service's refusal", async () => {
    await openApp(appDto(), {
      actionResult: {
        ok: false,
        intent: "logo",
        error: "The logo must be a PNG, JPEG or WebP file.",
        issues: [],
      },
    });
    await userEvent.upload(
      page.getByLabelText("Logo file"),
      new File(["<svg/>"], "logo.svg", { type: "image/svg+xml" }),
    );
    await userEvent.fill(page.getByRole("region", { name: "Logo" }).getByLabelText("Reason"), "New logo");
    await userEvent.click(page.getByRole("button", { name: "Save logo" }));
    await expect.element(page.getByText("The logo must be a PNG, JPEG or WebP file.")).toBeVisible();
  });
});

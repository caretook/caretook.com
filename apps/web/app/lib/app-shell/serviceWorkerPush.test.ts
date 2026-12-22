import { describe, expect, it } from "vitest";

import { pushPathOf, pushNotice, windowToReuse } from "./serviceWorkerPush";

const ORIGIN = "https://caretook.com";

describe("pushNotice", () => {
  it("shows a message, and keeps the page it opens", () => {
    const message = {
      title: "New problem report",
      body: "Tap to open",
      path: "/admin/reports",
      tag: "report",
    };
    expect(pushNotice(JSON.stringify(message))).toEqual({
      title: "New problem report",
      options: {
        body: "Tap to open",
        tag: "report",
        renotify: true,
        icon: "/icons/icon-192.png",
        data: { path: "/admin/reports" },
      },
    });
  });

  it.each([
    ["junk", "{not json"],
    ["empty text", ""],
    ["null", "null"],
    ["a message missing its title", JSON.stringify({ body: "b", path: "/admin/reports", tag: "report" })],
  ])("shows a plain notice opening /admin for %s", (_, text) => {
    const { title, options } = pushNotice(text);
    expect(title).toBe("Caretook");
    expect(options).toMatchObject({ body: "", data: { path: "/admin" } });
  });

  // A browser refuses `renotify` with an empty tag, so the push would show nothing.
  it("always has a tag", () => {
    expect(pushNotice("").options.tag).not.toBe("");
    expect(pushNotice(JSON.stringify({ title: "Test", tag: "" })).options.tag).not.toBe("");
  });
});

describe("pushPathOf", () => {
  it.each(["/admin", "/admin/reports", "/admin/waitlist?page=2#r1", "/app", "/app/groups/g1/entries/e1"])(
    "keeps %s",
    (path) => {
      expect(pushPathOf({ path })).toBe(path);
    },
  );

  it("judges a path by where it leads", () => {
    expect(pushPathOf({ path: "/admin/../app" })).toBe("/app");
    expect(pushPathOf({ path: "/app/%2e%2e/sign-out" })).toBe("/admin");
  });

  it.each([
    "https://example.com/admin",
    "//example.com/admin",
    "/\\example.com/admin",
    "//[",
    "/administrator",
    "/apps",
    "/sign-out",
    "/app/../sign-out",
    "",
    7,
    undefined,
  ])("opens /admin for %s", (path) => {
    expect(pushPathOf({ path })).toBe("/admin");
  });

  it("opens /admin for a notification with no data", () => {
    expect(pushPathOf(null)).toBe("/admin");
  });
});

describe("windowToReuse", () => {
  const at = (url: string) => ({ url });

  it("picks the window in /admin, never one showing the app or another site", () => {
    const admin = at(`${ORIGIN}/admin/users`);
    const others = [at(`${ORIGIN}/app`), at(`${ORIGIN}/administrator`), at("https://example.com/admin")];
    expect(windowToReuse([...others, admin], ORIGIN)).toBe(admin);
    expect(windowToReuse(others, ORIGIN)).toBeUndefined();
  });
});

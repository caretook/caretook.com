import { RouterContextProvider } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { sessionContext } from "~/lib/auth/session";

// This device's settings say the terms are owed.
vi.mock("~/lib/app-shell/me", () => ({
  settingsKnown: () => true,
  startSettings: () => undefined,
  termsOwed: () => Promise.resolve(true),
}));
const { termsGate } = await import("./termsGate");

/** A chunk that imports, or one that can't be fetched (offline, not cached). */
const LOADS = "data:text/javascript,export default 1";
const MISSING = "/assets/agree-loader-missing.js";

const withManifest = (agreeLoader: string) => {
  (globalThis as { __reactRouterManifest?: unknown }).__reactRouterManifest = {
    routes: {
      root: { id: "root", path: "", module: LOADS },
      agree: { id: "agree", parentId: "root", path: "agree", module: LOADS, clientLoaderModule: agreeLoader },
      app: { id: "app", parentId: "root", path: "app", module: LOADS },
    },
  };
};

const open = async () => {
  const context = new RouterContextProvider();
  context.set(sessionContext, { user: { id: "u1" } } as never);
  const request = new Request("http://localhost/app/groups/g/planner");
  try {
    return await termsGate({ request, context } as never, (() => Promise.resolve("page")) as never);
  } catch (thrown) {
    return (thrown as Response).headers.get("Location");
  }
};

afterEach(() => {
  delete (globalThis as { __reactRouterManifest?: unknown }).__reactRouterManifest;
});

it("sends someone owing the terms to /agree when its code loads, else opens the page", async () => {
  withManifest(LOADS);
  expect(await open()).toMatch(/^\/agree\?redirectTo=%2Fapp%2Fgroups%2Fg%2Fplanner$/);
  withManifest(MISSING);
  expect(await open()).toBe("page");
});

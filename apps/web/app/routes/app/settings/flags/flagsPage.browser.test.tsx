import { afterEach, describe, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { renderInRouter } from "../../../../../test/device";
import { accountSettings } from "../layout/settingsPages";
import * as flagsRoute from "./route";

// The Flags page: listed and reachable outside production only.

const ids = (env: string | undefined) => accountSettings(env).map((p) => p.id);

afterEach(() => vi.unstubAllEnvs());

describe("the Flags settings page", () => {
  test("is last in the list outside production and absent in production and the demo", () => {
    expect(ids(undefined).at(-1)).toBe("flags");
    expect(ids("staging").at(-1)).toBe("flags");
    expect(ids("production")).not.toContain("flags");
    expect(ids("demo")).not.toContain("flags");
  });

  test("the route is not found in production and the demo, and loads otherwise", () => {
    for (const env of ["production", "demo"]) {
      vi.stubEnv("APP_ENV", env);
      expect(() => flagsRoute.clientLoader()).toThrow();
    }
    vi.stubEnv("APP_ENV", "");
    expect(flagsRoute.clientLoader()).toBeNull();
  });

  test("renders the switches", async () => {
    vi.stubEnv("APP_ENV", "");
    const Page = flagsRoute.default;
    await renderInRouter(<Page />);
    await expect.element(page.getByRole("heading", { name: "Flags" })).toBeInTheDocument();
  });
});

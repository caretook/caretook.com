import { settings } from "@caretook/data/i18n";
import { afterEach, describe, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { renderInRouter } from "../../../../../test/device";
import { FLAGS } from "~/lib/app-shell/flags";
import { textOf } from "~/lib/i18n/text";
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
      let thrown: unknown;
      try {
        flagsRoute.clientLoader();
      } catch (error) {
        thrown = error;
      }
      // The loader throws `data()`, which only becomes an error response once the router handles it.
      expect(thrown).toMatchObject({ init: { status: 404 } });
    }
    vi.stubEnv("APP_ENV", "");
    expect(flagsRoute.clientLoader()).toBeNull();
  });

  test("renders the switches", async () => {
    vi.stubEnv("APP_ENV", "");
    const Page = flagsRoute.default;
    await renderInRouter(<Page />);
    // The heading is the page frame's; the switches' own output is a checkbox per
    // flag of `FLAGS`, or their empty state while it has none.
    const names = Object.keys(FLAGS);
    const switches =
      names.length === 0
        ? [page.getByText(textOf(settings)("flags.none"), { exact: true })]
        : names.map((name) => page.getByRole("checkbox", { name }));
    for (const item of switches) await expect.element(item).toBeVisible();
  });
});

import { settings } from "@caretook/data/i18n";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderInRouter } from "../../../../../test/device";
import { FLAGS_KEY } from "~/lib/app-shell/flags";
import { applyLanguage } from "~/lib/i18n/language";
import { textOf } from "~/lib/i18n/text";
import { FlagSwitches } from "./FlagSwitches";

// The Flags switches: each flag of a registry with its switch for this device,
// a mark when set away from the default, Reset, and the empty state.

const REGISTRY = {
  "test-alpha": { description: "The first made-up feature", production: false },
  "test-beta": { description: "The second made-up feature", production: true },
};

const stored = () => localStorage.getItem(FLAGS_KEY);
const box = (name: string) => page.getByRole("checkbox", { name });
const marks = () =>
  [...document.querySelectorAll("[data-flag-changed]")].map((m) => m.getAttribute("data-flag-changed"));
const reset = () => page.getByRole("button", { name: textOf(settings)("flags.reset") });

beforeEach(async () => {
  vi.stubEnv("APP_ENV", "");
  localStorage.removeItem(FLAGS_KEY);
  await applyLanguage("en");
});
afterEach(async () => {
  vi.unstubAllEnvs();
  localStorage.removeItem(FLAGS_KEY);
  await applyLanguage("en");
});

describe("the Flags switches", () => {
  test("lists each flag on; unchecking stores false and marks it; checking again drops both; Reset clears all", async () => {
    await renderInRouter(<FlagSwitches registry={REGISTRY} />);
    await expect.element(box("test-alpha")).toBeChecked();
    await expect.element(box("test-beta")).toBeChecked();
    await expect.element(box("test-alpha")).toHaveAccessibleDescription(/The first made-up feature/);
    expect(marks()).toEqual([]);
    await expect.element(reset()).not.toBeInTheDocument();

    await userEvent.click(box("test-alpha"));
    await expect.element(box("test-alpha")).not.toBeChecked();
    expect(JSON.parse(stored() ?? "{}")).toEqual({ "test-alpha": false });
    expect(marks()).toEqual(["test-alpha"]);

    await userEvent.click(box("test-alpha"));
    await expect.element(box("test-alpha")).toBeChecked();
    expect(stored()).toBeNull();
    expect(marks()).toEqual([]);

    await userEvent.click(box("test-alpha"));
    await userEvent.click(box("test-beta"));
    expect(JSON.parse(stored() ?? "{}")).toEqual({ "test-alpha": false, "test-beta": false });
    await userEvent.click(reset());
    expect(stored()).toBeNull();
    await expect.element(box("test-alpha")).toBeChecked();
    await expect.element(box("test-beta")).toBeChecked();
    expect(marks()).toEqual([]);
    await expect.element(reset()).not.toBeInTheDocument();
  });

  test("an override of a flag not in the registry shows no Reset", async () => {
    localStorage.setItem(FLAGS_KEY, JSON.stringify({ "test-gone": false }));
    await renderInRouter(<FlagSwitches registry={REGISTRY} />);
    await expect.element(box("test-alpha")).toBeChecked();
    await expect.element(reset()).not.toBeInTheDocument();
  });

  test("an override equal to the default shows no Reset and no mark; one away from it shows both", async () => {
    localStorage.setItem(FLAGS_KEY, JSON.stringify({ "test-alpha": true }));
    await renderInRouter(<FlagSwitches registry={REGISTRY} />);
    await expect.element(box("test-alpha")).toBeChecked();
    expect(marks()).toEqual([]);
    await expect.element(reset()).not.toBeInTheDocument();

    await userEvent.click(box("test-beta"));
    await expect.element(box("test-beta")).not.toBeChecked();
    expect(marks()).toEqual(["test-beta"]);
    await expect.element(reset()).toBeVisible();
  });

  test("an empty registry shows the empty state", async () => {
    await renderInRouter(<FlagSwitches registry={{}} />);
    await expect.element(page.getByText(textOf(settings)("flags.none"), { exact: true })).toBeVisible();
    expect(document.querySelector("input[type=checkbox]")).toBeNull();
  });

  test("the words come from the catalog: Spanish renders Spanish", async () => {
    await applyLanguage("es");
    const t = textOf(settings);
    await renderInRouter(<FlagSwitches registry={REGISTRY} />);
    await expect.element(page.getByText(t("flags.help"), { exact: true })).toBeVisible();
    await userEvent.click(box("test-alpha"));
    await expect.element(page.getByText(t("flags.changed"), { exact: true })).toBeVisible();
    await expect.element(reset()).toBeVisible();
  });
});

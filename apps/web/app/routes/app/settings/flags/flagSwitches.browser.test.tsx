import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderInRouter } from "../../../../../test/device";
import { found } from "../../../../../test/found";
import { FLAGS_KEY } from "~/lib/app-shell/flags";
import { applyLanguage } from "~/lib/i18n/language";
import { FlagSwitches } from "./FlagSwitches";

// The Flags switches: each flag of a registry with its switch for this device,
// a mark when set away from the default, Reset, and the empty state.

const REGISTRY = {
  "test-alpha": { description: "The first made-up feature", production: false },
  "test-beta": { description: "The second made-up feature", production: true },
};

const stored = () => localStorage.getItem(FLAGS_KEY);
const box = (name: string) => page.getByRole("checkbox", { name });
const marks = () => document.querySelectorAll("[data-flag-changed]");

beforeEach(() => {
  vi.stubEnv("APP_ENV", "");
  localStorage.removeItem(FLAGS_KEY);
});
afterEach(() => {
  vi.unstubAllEnvs();
  localStorage.removeItem(FLAGS_KEY);
});

describe("the Flags switches", () => {
  test("lists each flag on; unchecking stores false and marks it; checking again drops both; Reset clears all", async () => {
    await renderInRouter(<FlagSwitches registry={REGISTRY} />);
    await found(() => document.body.textContent?.includes("The first made-up feature"));
    await expect.element(box("test-alpha")).toBeChecked();
    await expect.element(box("test-beta")).toBeChecked();
    expect(marks()).toHaveLength(0);

    await userEvent.click(box("test-alpha"));
    await expect.element(box("test-alpha")).not.toBeChecked();
    expect(JSON.parse(stored() ?? "{}")).toEqual({ "test-alpha": false });
    expect(marks()).toHaveLength(1);

    await userEvent.click(box("test-alpha"));
    await expect.element(box("test-alpha")).toBeChecked();
    expect(stored()).toBeNull();
    expect(marks()).toHaveLength(0);

    await userEvent.click(box("test-alpha"));
    await userEvent.click(box("test-beta"));
    expect(JSON.parse(stored() ?? "{}")).toEqual({ "test-alpha": false, "test-beta": false });
    await userEvent.click(page.getByRole("button", { name: "Reset all" }));
    expect(stored()).toBeNull();
    await expect.element(box("test-beta")).toBeChecked();
    expect(document.body.textContent).not.toContain("Reset all");
  });

  test("an empty registry shows the empty state", async () => {
    await renderInRouter(<FlagSwitches registry={{}} />);
    await found(() => document.body.textContent?.includes("There are no flags right now."));
  });

  test("the words come from the catalog: Spanish renders Spanish", async () => {
    await applyLanguage("es");
    await renderInRouter(<FlagSwitches registry={REGISTRY} />);
    await found(() => document.body.textContent?.includes("Solo se guarda en este dispositivo"));
    await userEvent.click(box("test-alpha"));
    await found(() => document.body.textContent?.includes("Cambiado en este dispositivo"));
    expect(document.body.textContent).toContain("Restablecer todo");
  });
});

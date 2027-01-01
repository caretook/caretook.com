import { settings as settingsText } from "@caretook/data/i18n";
import { beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { cleanup } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { lightAtOpen } from "~/lib/scan/scanLight";
import { renderWithDevice } from "../../../../../test/device";
import { capture, onPhone } from "../../../../../test/standInCapture";
import * as display from "./route";

vi.mock("@capacitor/core", () => import("../../../../../test/standInCapture"));
vi.mock("@capacitor/app", () => import("../../../../../test/standInCapture"));
vi.mock("capacitor-secure-storage-plugin", () => import("../../../../../test/emptyKeychain"));
// The phone's SQLite: the browser's, which has the same class.
vi.mock("@powersync/capacitor", async () => ({
  PowerSyncDatabase: (await import("@powersync/web")).PowerSyncDatabase,
}));

const text = settingsText.text.scanLight;
const URL = "/app/settings/display";
const open = () => renderWithDevice({ route: { path: URL, module: display }, url: URL });
const slider = () => page.getByRole("slider", { name: text.title });
const reset = () => page.getByRole("button", { name: text.reset, exact: true });

beforeEach(() => {
  capture.reset();
  onTestFinished(() => localStorage.removeItem("caretook:scan-light-from"));
});

test("on the iPhone the light's slider goes from never to always, counts at once, and Reset takes it back", async () => {
  onPhone();
  await open();
  await expect.element(slider()).toHaveAttribute("aria-valuetext", text.says.dim);
  expect(lightAtOpen()).toEqual({ below: 3.5 });
  // No other build than a try says how dark the last scan was.
  expect(document.querySelector("[data-light-look]")).toBeNull();
  expect(reset().query()).toBeNull();

  (slider().element() as HTMLElement).focus();
  await userEvent.keyboard("{Home}");
  await expect.element(slider()).toHaveAttribute("aria-valuetext", text.says.never);
  expect(lightAtOpen()).toBe(false);
  await userEvent.keyboard("{End}");
  await expect.element(slider()).toHaveAttribute("aria-valuetext", text.says.always);
  expect(lightAtOpen()).toBe(true);

  expect(reset().element().getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  await userEvent.click(reset());
  await expect.element(slider()).toHaveAttribute("aria-valuetext", text.says.dim);
  expect(lightAtOpen()).toEqual({ below: 3.5 });
});

test("a try says what the last scan measured, beside what is set", async () => {
  onPhone();
  capture.look = { seen: 2.13, on: true };
  await open();
  await expect.element(page.getByText(/2\.1.*light on.*3\.5/)).toBeVisible();
});

test("an Android phone has the setting only where it has a light", async () => {
  onPhone("android");
  await open();
  await expect.element(slider()).toBeVisible();
  await cleanup();
  capture.hasLight = false;
  await open();
  await expect.element(page.getByRole("heading", { name: settingsText.text.units.title })).toBeVisible();
  expect(slider().query()).toBeNull();
});

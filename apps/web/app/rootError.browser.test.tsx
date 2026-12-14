import { page } from "vitest/browser";
import { expect, test } from "vitest";

import { renderInRouter } from "../test/device";
import { SUPPORT_EMAIL } from "./lib/app-shell/supportEmail";
import { applyLanguage } from "./lib/i18n/language";
import { deviceText } from "./lib/i18n/text";
import { ErrorBoundary } from "./root";

// The root's error page, which a signed-out page shows too: it has only the text those load.

const show = (error: unknown) => renderInRouter(<ErrorBoundary {...{ error, params: {} }} />);
const notFound = { status: 404, statusText: "Not Found", internal: true, data: null };

// One test, English first (the default language), then Spanish with only the signed-out text loaded.
test("a missing page says so in English, then in Spanish with only the signed-out text loaded", async () => {
  const english = await show(notFound);
  await expect.element(page.getByText("Page not found.")).toBeVisible();
  await english.screen.unmount();
  await applyLanguage("es", ["public"]);
  expect(deviceText.hasResourceBundle("es", "common")).toBe(true);
  expect(deviceText.hasResourceBundle("es", "frame")).toBe(false);
  const { screen } = await show(notFound);
  await expect.element(page.getByRole("heading", { name: "404" })).toBeVisible();
  await expect.element(page.getByText("No encontramos esta página.")).toBeVisible();
  await screen.unmount();
  await show({ ...notFound, status: 500, statusText: "" });
  await expect.element(page.getByText("Ocurrió un error inesperado.")).toBeVisible();
});

test("an error links to the support address, and a missing page doesn't", async () => {
  const missing = await show(notFound);
  await expect.element(page.getByRole("heading", { name: "404" })).toBeVisible();
  expect(page.getByRole("link").elements()).toHaveLength(0);
  await missing.screen.unmount();
  // Not a response: what a crash while rendering or loading gives.
  await show(new Error("made up"));
  await expect
    .element(page.getByRole("link", { name: SUPPORT_EMAIL }))
    .toHaveAttribute("href", `mailto:${SUPPORT_EMAIL}`);
});

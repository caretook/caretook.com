import { page } from "vitest/browser";
import { expect, test } from "vitest";

import { renderInRouter } from "../test/device";
import { applyLanguage } from "./lib/i18n/language";
import { deviceText } from "./lib/i18n/text";
import { ErrorBoundary } from "./root";

// The root's error page, which a signed-out page shows too: it has only the text those load.

type Props = Parameters<typeof ErrorBoundary>[0];
const show = (error: unknown) => renderInRouter(<ErrorBoundary {...({ error, params: {} })} />);
const notFound = { status: 404, statusText: "Not Found", internal: true, data: null };

test("a missing page says so in Spanish with only the signed-out text loaded", async () => {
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

test("in English it says what it always has", async () => {
  await show(notFound);
  await expect.element(page.getByText("Page not found.")).toBeVisible();
});

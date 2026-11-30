import { common } from "@caretook/data/i18n";
import { createRoutesStub } from "react-router";
import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { AuthCard } from "./AuthCard";

// The language's text never arrives.
vi.mock("~/lib/i18n/language", async (original) => ({
  ...(await original<object>()),
  chooseLanguage: () => Promise.resolve("failed"),
}));

test("a switch that can't load its text says so, and the page stays as it was", async () => {
  const Stub = createRoutesStub([{ path: "/", Component: () => <AuthCard title="Page">x</AuthCard> }]);
  await render(<Stub />);
  await userEvent.click(page.getByRole("radio", { name: "Español" }));
  await expect.element(page.getByRole("alert")).toHaveTextContent(common.text.language.failed);
  await expect.element(page.getByRole("radio", { name: "English" })).toBeChecked();
});

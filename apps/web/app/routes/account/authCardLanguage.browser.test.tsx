import { common } from "@caretook/data/i18n";
import { createRoutesStub } from "react-router";
import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { AuthCard } from "./AuthCard";

test("a switch that can't load its text says so, and the page stays as it was", async () => {
  const Stub = createRoutesStub([
    {
      path: "/",
      Component: () => (
        <AuthCard title="Page" pickLanguage={() => Promise.resolve("failed")}>
          x
        </AuthCard>
      ),
    },
  ]);
  await render(<Stub />);
  await userEvent.click(page.getByRole("radio", { name: "Español" }));
  await expect.element(page.getByRole("alert")).toHaveTextContent(common.text.language.failed);
  await expect.element(page.getByRole("radio", { name: "English" })).toBeChecked();
});

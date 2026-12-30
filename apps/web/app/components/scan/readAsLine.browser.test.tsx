import { scan } from "@caretook/data/i18n";
import { createMemoryRouter, RouterProvider } from "react-router";
import { expect, test, vi } from "vitest";
import { render } from "vitest-browser-react";
import { textOf } from "~/lib/i18n/text";
import { ReadAsLine } from "./ReadAsMenu";

const PROMPTS = Object.keys(scan.text.review.notThis) as (keyof typeof scan.text.review.notThis)[];

test("the last line asks by the catalog's own prompt for its kind, and a kind with none has the menu alone", async () => {
  const line = (as: string) => (
    <RouterProvider
      router={createMemoryRouter([
        { path: "*", element: <ReadAsLine as={as} ways={[{ id: as, label: as }]} onChange={vi.fn()} /> },
      ])}
    />
  );
  const root = () => document.querySelector<HTMLElement>("[data-scan-read-as]");
  const screen = await render(line("noPromptOfItsOwn"));
  const alone = root()?.querySelector("button")?.textContent;
  expect(root()?.textContent).toBe(alone);
  for (const as of PROMPTS) {
    await screen.rerender(line(as));
    await expect.poll(() => root()?.textContent).toContain(textOf(scan)(`review.notThis.${as}`));
    expect(root()?.querySelector("button")?.textContent).toBe(alone);
  }
});

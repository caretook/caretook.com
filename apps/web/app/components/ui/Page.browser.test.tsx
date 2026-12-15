import { describe, expect, test } from "vitest";

import { renderInRouter } from "../../../test/device";
import { Page, PageHeader } from "./index";

describe("Page", () => {
  test("is the page's one main, passes data-* through, and its header shows the description", async () => {
    const { screen } = await renderInRouter(
      <Page data-example-page="x">
        <PageHeader title="Example" description="The rounds." />
      </Page>,
    );
    const mains = document.querySelectorAll("main");
    expect(mains).toHaveLength(1);
    expect(mains[0]?.getAttribute("data-example-page")).toBe("x");
    await expect.element(screen.getByRole("heading", { level: 1, name: "Example" })).toBeVisible();
    await expect.element(screen.getByText("The rounds.")).toBeVisible();
  });
});

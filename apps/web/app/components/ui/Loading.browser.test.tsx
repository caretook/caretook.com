import { describe, expect, test } from "vitest";

import { renderInRouter } from "../../../test/device";
import { Loading, Skeleton } from "./index";

describe("Loading", () => {
  test("is a status named by its label; with lines a skeleton stands in, hidden from assistive tech", async () => {
    const { screen } = await renderInRouter(
      <>
        <Loading label="Loading…" />
        <Loading label="Loading members…" lines={2} />
        <Skeleton lines={4} />
      </>,
    );
    const plain = screen.getByRole("status", { name: "Loading…" });
    await expect.element(plain).toBeVisible();
    await expect.element(plain).toHaveTextContent("Loading…");
    await expect.element(screen.getByRole("status", { name: "Loading members…" })).toBeInTheDocument();
    const skeletons = [...document.querySelectorAll<HTMLElement>("[data-skeleton]")];
    expect(skeletons.map((s) => s.children.length)).toEqual([2, 4]);
    expect(skeletons.map((s) => s.getAttribute("aria-hidden"))).toEqual(["true", "true"]);
  });
});

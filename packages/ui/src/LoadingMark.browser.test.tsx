import { describe, expect, test } from "vitest";
import { page } from "vitest/browser";

import { renderInRouter } from "../test/render";
import { LoadingMark } from "./index";

// The loading look: the step's words as a polite status, a detail that isn't announced, a labelled
// progress bar only when given, and the app's mark in place of the plain one.

describe("LoadingMark", () => {
  test("shows the step as a status, a hidden detail and a labelled bar only when given", async () => {
    await renderInRouter(
      <>
        <LoadingMark message="Getting your lists…" detail="40%" progress={{ value: 60, label: "Starting" }} />
        <LoadingMark message="Getting the page…" mark={<span data-own-mark="">Mark</span>} />
      </>,
    );
    const status = page.getByRole("status", { name: "Getting your lists…" });
    await expect.element(status).toHaveTextContent("Getting your lists…");
    await expect.element(status).not.toHaveTextContent("40%");
    const detail = document.querySelector("[data-loading-detail]");
    expect(detail?.getAttribute("aria-hidden")).toBe("true");
    await expect.element(page.getByRole("progressbar", { name: "Starting" })).toHaveAttribute("value", "60");
    await expect.element(page.getByRole("status", { name: "Getting the page…" })).toBeInTheDocument();
    expect(document.querySelectorAll("progress")).toHaveLength(1);
    // The plain mark on the first, the app's own on the second.
    expect(document.querySelectorAll("svg rect.fill-primary")).toHaveLength(1);
    expect(document.querySelectorAll("[data-own-mark]")).toHaveLength(1);
  });
});

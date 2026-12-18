import { Pill } from "lucide-react";
import { describe, expect, test } from "vitest";
import { page } from "vitest/browser";

import { renderInRouter } from "../../../test/device";
import { RecordLink } from "./index";

describe("RecordLink", () => {
  test("is one link named by its text, with a hidden icon chip", async () => {
    await renderInRouter(
      <RecordLink to="/meds/1" icon={Pill} accent="teal" data-record="1">
        Metformin
      </RecordLink>,
    );
    const link = page.getByRole("link", { name: "Metformin", exact: true });
    await expect.element(link).toHaveAttribute("href", "/meds/1");
    await expect.element(link).toHaveAttribute("data-record", "1");
    expect(document.querySelectorAll("a")).toHaveLength(1);
    expect(link.element().querySelector("[data-icon-chip]")?.getAttribute("aria-hidden")).toBe("true");
  });

  test("takes its aria-label as its name", async () => {
    await renderInRouter(
      <RecordLink to="/meds/1" icon={Pill} aria-label="Open the Evening dose">
        Evening
      </RecordLink>,
    );
    await expect.element(page.getByRole("link", { name: "Open the Evening dose" })).toBeVisible();
  });

  test.each(["light", "dark"] as const)("reads as text, not a blue link, in %s", async (theme) => {
    await renderInRouter(
      <div className="text-primary">
        <span className="text-base-content" data-text>
          Text
        </span>
        <RecordLink to="/meds/1" icon={Pill}>
          Metformin
        </RecordLink>
      </div>,
      { theme },
    );
    const link = page.getByRole("link", { name: "Metformin" }).element();
    const text = getComputedStyle(document.querySelector("[data-text]")!).color;
    for (const part of [link, link.querySelector("span:last-child")!]) {
      expect(getComputedStyle(part).color).toBe(text);
      expect(getComputedStyle(part).textDecorationLine).toBe("none");
    }
  });
});

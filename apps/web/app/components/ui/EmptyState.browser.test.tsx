import { Stethoscope } from "lucide-react";
import { describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInRouter } from "../../../test/device";
import { found } from "../../../test/found";
import { EmptyState } from "./index";

describe("EmptyState", () => {
  test("is one quiet line with no action and no circle by default", async () => {
    const { screen } = await renderInRouter(<EmptyState>No one is waiting.</EmptyState>);
    await expect.element(screen.getByText("No one is waiting.")).toBeVisible();
    await expect.element(screen.getByRole("button")).not.toBeInTheDocument();
    await expect.element(screen.getByRole("link")).not.toBeInTheDocument();
    expect(document.querySelector("[data-icon-chip]")).toBeNull();
  });

  test("with an icon, a hidden circle sits above the line; its action is a link given a place and a button given a callback", async () => {
    const onAction = vi.fn();
    const { screen, location } = await renderInRouter(
      <>
        <EmptyState
          icon={Stethoscope}
          accent="lime"
          action={{ label: "Add a provider", to: "/providers/new" }}
        >
          No providers yet.
        </EmptyState>
        <EmptyState icon={Stethoscope} accent="lime" action={{ label: "Invite someone", onAction }}>
          No invites yet.
        </EmptyState>
      </>,
    );
    const circle = await found(() => document.querySelector<HTMLElement>("[data-icon-chip]"));
    expect(circle.getAttribute("aria-hidden")).toBe("true");
    expect(circle.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      page.getByText("No providers yet.").element().getBoundingClientRect().top,
    );
    await userEvent.click(screen.getByRole("button", { name: "Invite someone" }));
    expect(onAction).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole("link", { name: "Add a provider" }));
    await expect.poll(location).toBe("/providers/new");
  });
});

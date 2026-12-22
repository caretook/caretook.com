import { Stethoscope } from "lucide-react";
import { describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInRouter } from "../test/render";
import { found } from "../test/found";
import { Button, EmptyState } from "./index";

describe("EmptyState", () => {
  test.each(["light", "dark"] as const)(
    "its action keeps an edge on the tinted page in %s",
    async (theme) => {
      const { screen } = await renderInRouter(
        <div className="bg-base-200">
          <EmptyState action={{ label: "Add", name: "Add refill details", to: "/edit" }}>
            None yet.
          </EmptyState>
          <Button variant="outlined" size="sm">
            Outlined
          </Button>
        </div>,
        { theme },
      );
      const look = (el: Element) => {
        const { backgroundColor, borderTopColor, borderTopWidth } = getComputedStyle(el);
        return { backgroundColor, borderTopColor, borderTopWidth };
      };
      const action = await found(() => screen.getByRole("link", { name: "Add refill details" }).element());
      const seen = look(action);
      expect(seen).toEqual(look(screen.getByRole("button", { name: "Outlined" }).element()));
      expect(seen.borderTopWidth).not.toBe("0px");
      expect(seen.borderTopColor).not.toBe(
        getComputedStyle(document.querySelector(".bg-base-200")!).backgroundColor,
      );
    },
  );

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

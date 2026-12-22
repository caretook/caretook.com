import { Copy, Ellipsis, EllipsisVertical, Plus } from "lucide-react";
import { describe, expect, onTestFinished, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInRouter } from "../test/render";
import { buttonClass } from "./buttonClass";
import { Menu } from "./index";

const classSet = (el: Element) => [...el.classList].sort();
const ITEMS = [{ id: "edit", label: "Edit", onAction: () => undefined }];

describe("Menu's trigger", () => {
  test("given a look, it carries the classes buttonClass gives for it, then its outer classes", async () => {
    const { screen } = await renderInRouter(
      <>
        <Menu label="Add" title="Add" variant="primary" size="sm" shape="square" items={ITEMS}>
          <Plus className="size-4" aria-hidden="true" />
        </Menu>
        <Menu label="More" variant="ghost" className="ml-auto" items={ITEMS}>
          <EllipsisVertical className="size-4" aria-hidden="true" />
        </Menu>
        <Menu label="Plain" className="ml-auto" items={ITEMS}>
          <EllipsisVertical className="size-4" aria-hidden="true" />
        </Menu>
      </>,
    );
    const add = screen.getByRole("button", { name: "Add" });
    expect(classSet(add.element())).toEqual(
      buttonClass({ variant: "primary", size: "sm", shape: "square" }).split(" ").sort(),
    );
    await expect.element(add).toHaveAttribute("title", "Add");
    expect(classSet(screen.getByRole("button", { name: "More" }).element())).toEqual(
      [...buttonClass({ variant: "ghost" }).split(" "), "ml-auto"].sort(),
    );
    expect(classSet(screen.getByRole("button", { name: "Plain" }).element())).toEqual(
      [...buttonClass().split(" "), "ml-auto"].sort(),
    );
  });
});

describe("a menu reopened while it fades out", () => {
  test("Enter on the trigger mid-fade puts focus on its first item, and Escape closes it, focus back on the trigger", async () => {
    const { screen } = await renderInRouter(
      <Menu label="Actions" items={[...ITEMS, { id: "copy", label: "Copy", onAction: () => undefined }]}>
        ⋯
      </Menu>,
    );
    const trigger = screen.getByRole("button", { name: "Actions" });
    await userEvent.click(trigger);
    const panel = page.getByRole("menu").element().parentElement as HTMLElement;
    await expect.poll(() => getComputedStyle(panel).opacity).toBe("1");
    // A long fade-out, so the reopen surely lands inside it.
    const slowExit = document.createElement("style");
    slowExit.textContent = ":root:root { --motion-exit: 2s; }";
    document.head.append(slowExit);
    onTestFinished(() => slowExit.remove());
    await userEvent.keyboard("{Escape}");
    expect(panel.hasAttribute("data-exiting")).toBe(true);
    // Focus back on the trigger mid-fade, as a screen puts it after an item's action (a todo's Move).
    (trigger.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByRole("menuitem", { name: "Edit" })).toHaveFocus();
    slowExit.remove();
    await userEvent.keyboard("{Escape}");
    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
    await expect.element(trigger).toHaveFocus();
  });
});

describe("an item's icon", () => {
  test("with a chip, an item's and a group's icon is a chip outside its name; without, a line icon", async () => {
    await renderInRouter(
      <Menu
        label="Add"
        items={[
          { id: "note", label: "Note", icon: Copy, chip: { accent: "teal" }, onAction: () => undefined },
          { type: "group", id: "more", label: "Vitals", icon: Plus, chip: { accent: "pink" }, items: ITEMS },
          { id: "copy", label: "Copy", icon: Copy, onAction: () => undefined },
        ]}
      >
        +
      </Menu>,
    );
    await userEvent.click(page.getByRole("button", { name: "Add" }));
    const chipOf = (name: string) =>
      page.getByRole("menuitem", { name, exact: true }).element().querySelector("[data-icon-chip]");
    await expect.element(page.getByRole("menu")).toBeVisible();
    expect(chipOf("Note")).not.toBeNull();
    expect(chipOf("Vitals")).not.toBeNull();
    expect(chipOf("Copy")).toBeNull();
  });
});

describe("a long menu", () => {
  const MANY = Array.from({ length: 20 }, (_, i) => ({
    id: `i${i}`,
    label: `Item ${i}`,
    onAction: () => undefined,
  }));
  const open = async (scrollable: boolean) => {
    await renderInRouter(
      <Menu label="Pick" items={MANY} scrollable={scrollable}>
        Pick
      </Menu>,
    );
    await userEvent.click(page.getByRole("button", { name: "Pick" }));
    await expect.element(page.getByRole("menuitem", { name: "Item 19" })).toBeInTheDocument();
    const menu = page.getByRole("menu").element() as HTMLElement;
    return { menu, box: menu.parentElement as HTMLElement };
  };

  test("scrollable, it stops at 320px with room to spare and scrolls to its last item", async () => {
    const { box } = await open(true);
    expect(box.offsetHeight).toBeLessThanOrEqual(320);
    expect(box.getBoundingClientRect().bottom).toBeLessThan(window.innerHeight - 100);
    expect(box.scrollHeight).toBeGreaterThan(box.clientHeight);
    box.scrollTop = box.scrollHeight;
    await expect.poll(() => box.scrollTop).toBeGreaterThan(0);
  });

  test("not scrollable, it shows every item at full height", async () => {
    const { menu, box } = await open(false);
    expect(menu.offsetHeight).toBeGreaterThan(320);
    expect(box.offsetHeight).toBeGreaterThanOrEqual(menu.offsetHeight);
  });
});

describe("on a phone", () => {
  test("a ⋯ at the screen's right edge opens a menu inside the screen, its long item whole inside it", async () => {
    // A ⋯ with a long item.
    const label = "Move this record to another list";
    await renderInRouter(
      <div className="flex justify-end p-4">
        <Menu
          label="More"
          variant="ghost"
          size="sm"
          shape="square"
          items={[{ id: "copy", label, icon: Copy, onAction: () => undefined }]}
        >
          <Ellipsis className="size-4" aria-hidden="true" />
        </Menu>
      </div>,
      { width: 375 },
    );
    await userEvent.click(page.getByRole("button", { name: "More" }));
    const item = page.getByRole("menuitem", { name: label });
    await expect.element(item).toBeVisible();
    const box = (page.getByRole("menu").element().parentElement as HTMLElement).getBoundingClientRect();
    const row = item.element().getBoundingClientRect();
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(window.innerWidth);
    expect(row.left).toBeGreaterThanOrEqual(box.left);
    expect(row.right).toBeLessThanOrEqual(box.right);
    // Not cut short either: the label wraps.
    const text = item.element().querySelector("span") as HTMLElement;
    expect(text.scrollWidth).toBeLessThanOrEqual(text.clientWidth);
  });
});

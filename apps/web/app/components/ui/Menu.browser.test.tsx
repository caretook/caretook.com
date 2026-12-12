import { EllipsisVertical, Plus } from "lucide-react";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInRouter } from "../../../test/device";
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

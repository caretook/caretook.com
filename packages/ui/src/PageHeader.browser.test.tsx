import { Pill, Printer } from "lucide-react";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInRouter } from "../test/render";
import { found } from "../test/found";
import { buttonClass } from "./buttonClass";
import { Button, PageHeader } from "./index";

const controls = () => [...document.querySelectorAll<HTMLElement>("header a, header button")];
const PRINT = (
  <Button size="sm" variant="ghost" icon={Printer}>
    Print
  </Button>
);

describe("PageHeader's add", () => {
  test("as a link: the last control, after the actions, named by its label with it as its title, a + going to its target", async () => {
    const { screen, location } = await renderInRouter(
      <PageHeader
        title="Contacts"
        actions={PRINT}
        add={{ label: "Add contact", to: "/contacts/new", state: { sheet: true }, "data-add-provider": "" }}
      />,
    );
    const add = screen.getByRole("link", { name: "Add contact" });
    await expect.element(add).toHaveAttribute("title", "Add contact");
    await expect.element(add).toHaveAttribute("data-add-provider", "");
    expect(add.element().textContent).toBe("");
    expect(controls().map((c) => c.getAttribute("aria-label") ?? c.textContent)).toEqual([
      "Print",
      "Add contact",
    ]);
    await userEvent.click(add);
    await expect.poll(location).toBe("/contacts/new");
  });

  test("as a callback: a button that calls back", async () => {
    let pressed = 0;
    const { screen } = await renderInRouter(
      <PageHeader title="Care periods" add={{ label: "Add period", onPress: () => pressed++ }} />,
    );
    const add = screen.getByRole("button", { name: "Add period" });
    await expect.element(add).toHaveAttribute("title", "Add period");
    await userEvent.click(add);
    expect(pressed).toBe(1);
  });

  test("with another look, it is the same + in that look", async () => {
    const { screen } = await renderInRouter(
      <PageHeader title="Medications" add={{ label: "Add", variant: "outlined", items: [] }} />,
    );
    const add = screen.getByRole("button", { name: "Add" }).element();
    expect([...add.classList].sort()).toEqual(
      buttonClass({ variant: "outlined", size: "sm", shape: "square" }).split(" ").sort(),
    );
  });

  test("as menu items: the + opens a menu that lists them, and an item acts", async () => {
    const chosen: string[] = [];
    const { screen } = await renderInRouter(
      <PageHeader
        title="Planner"
        actions={PRINT}
        add={{
          label: "Add",
          "data-add-menu": "",
          items: [
            { id: "appointment", label: "Event", onAction: () => chosen.push("appointment") },
            { id: "todo", label: "Todo", onAction: () => chosen.push("todo") },
          ],
        }}
      />,
    );
    const add = screen.getByRole("button", { name: "Add", exact: true });
    await expect.element(add).toHaveAttribute("title", "Add");
    await expect.element(add).toHaveAttribute("data-add-menu", "");
    expect(controls().at(-1)).toBe(add.element());
    await userEvent.click(add);
    const menu = page.getByRole("menu", { name: "Add" });
    await expect.element(menu).toBeVisible();
    expect(
      menu
        .getByRole("menuitem")
        .elements()
        .map((el) => el.textContent),
    ).toEqual(["Event", "Todo"]);
    await userEvent.click(page.getByRole("menuitem", { name: "Todo" }));
    expect(chosen).toEqual(["todo"]);
  });

  test("without add the header holds the actions only; with neither, only its title", async () => {
    await renderInRouter(
      <>
        <PageHeader title="Medications" actions={PRINT} add={false} />
        <PageHeader title="Contacts" />
      </>,
    );
    const bare = await found(() => document.querySelectorAll("header")[1]);
    const withActions = document.querySelectorAll("header")[0]!;
    expect([...withActions.querySelectorAll("a, button")].map((c) => c.textContent)).toEqual(["Print"]);
    expect([...bare.children].map((el) => el.tagName)).toEqual(["H1"]);
    expect(bare.querySelector("h1")?.hasAttribute("data-page-title"), "marked for an app's bar").toBe(true);
  });
});

describe("PageHeader's section chip", () => {
  test("is hidden, so the h1 is named by the title alone; without an icon there is no chip", async () => {
    const { screen } = await renderInRouter(
      <>
        <PageHeader title="Medications" icon={Pill} accent="teal" />
        <PageHeader title="Contacts" />
      </>,
    );
    await expect
      .element(screen.getByRole("heading", { level: 1, name: "Medications", exact: true }))
      .toBeVisible();
    const chip = await found(() => document.querySelector("header [data-icon-chip]"));
    expect(chip.getAttribute("aria-hidden")).toBe("true");
    expect(document.querySelectorAll("[data-icon-chip]")).toHaveLength(1);
  });
});

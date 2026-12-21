import { afterEach, describe, expect, test } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";

import { heldLook } from "../test/press";
import { renderInRouter } from "../test/render";
import { Button, Chevron, Collapse, LINK, List, ListRow, Menu, TabNav } from "./index";

// The kit's motion on what moves: under "reduce motion" nothing has a transition or
// an animation. Reduced motion is emulated from this file (Chrome DevTools),
// reset after each test.

/** Chrome DevTools, for media emulation (Vitest types the session loosely). */
const devtools = () => cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> };

afterEach(async () => {
  await devtools().send("Emulation.setEmulatedMedia", { features: [] });
});

const seconds = (list: string) => list.split(",").map((s) => parseFloat(s));

function Moving() {
  return (
    <div>
      <Button variant="primary">Save</Button>
      <Button>Cancel</Button>
      <List label="Pharmacies">
        <ListRow to="/pharmacy" data-row="">
          Corner Pharmacy
        </ListRow>
      </List>
      <Collapse open id="region">
        <p>Open until 9 pm</p>
      </Collapse>
      <Chevron open />
    </div>
  );
}

const subjects = () => ({
  save: document.querySelector("button")!,
  cancel: document.querySelectorAll("button")[1]!,
  row: document.querySelector<HTMLElement>("[data-row]")!,
  region: document.getElementById("region")!,
  chevron: document.querySelector("svg")!,
});

describe("motion", () => {
  test("with reduced motion, no button, list row, Collapse or Chevron has a transition or animation", async () => {
    await devtools().send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
    await renderInRouter(<Moving />);
    for (const [name, el] of Object.entries(subjects())) {
      const style = getComputedStyle(el);
      const longest = Math.max(...seconds(style.transitionDuration), ...seconds(style.animationDuration));
      expect({ name, longest }).toEqual({ name, longest: 0 });
    }
  });
});

// What a finger sees the moment it lands, before the tap does anything; a colour or a fade, so
// "reduce motion" (which `heldLook` turns on) keeps it.
describe("held down", () => {
  test("a tab, a link and a menu's item look pressed; a disabled item doesn't", async () => {
    await renderInRouter(
      <>
        <TabNav
          label="Planner"
          tabs={[
            { label: "Upcoming", to: "/" },
            { label: "Past", to: "/past" },
          ]}
        />
        <a href="#top" className={LINK}>
          Back to the top
        </a>
        <Menu
          label="Actions"
          items={[
            { id: "edit", label: "Edit", onAction: () => undefined },
            { id: "print", label: "Print", isDisabled: true, onAction: () => undefined },
          ]}
        >
          ⋯
        </Menu>
      </>,
    );
    const looks = async (el: Element) => {
      const { rest, held } = await heldLook(el);
      return JSON.stringify(rest) !== JSON.stringify(held);
    };
    for (const name of ["Upcoming", "Past", "Back to the top"])
      expect({ name, pressed: await looks(page.getByRole("link", { name }).element()) }).toEqual({
        name,
        pressed: true,
      });
    const item = async (name: string) => {
      await userEvent.click(page.getByRole("button", { name: "Actions" }));
      const el = page.getByRole("menuitem", { name }).element();
      const pressed = await looks(el);
      await userEvent.keyboard("{Escape}");
      await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
      return pressed;
    };
    expect(await item("Edit")).toBe(true);
    expect(await item("Print")).toBe(false);
  });
});

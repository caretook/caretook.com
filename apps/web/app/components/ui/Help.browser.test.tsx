import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInRouter } from "../../../test/device";
import { found } from "../../../test/found";
import { HelpButton, HelpPanel, Sheet, useHelp } from "./index";

const ask = () => page.getByRole("button", { name: "About water" });
const dialog = () => page.getByRole("dialog", { name: "Counting water" });
const content = () => page.getByRole("button", { name: "Read more" });

function Parts({ help }: { help: ReturnType<typeof useHelp> }) {
  return (
    <>
      <HelpButton label="About water" help={help} />
      <HelpPanel help={help} title="Counting water" data-probe="">
        <button type="button">Read more</button>
      </HelpPanel>
    </>
  );
}

function Own() {
  return <Parts help={useHelp()} />;
}

/** As a component that holds the state and renders the sheet itself. */
function Above({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const help = useHelp();
  return (
    <Sheet isOpen onOpenChange={onOpenChange} title="Log water">
      <Parts help={help} />
    </Sheet>
  );
}

describe("help", () => {
  test("on a page the ? opens a dialog named by its title; Done and Escape each close it, focus back on the ?", async () => {
    await renderInRouter(<Own />);
    await expect.element(ask()).toHaveAttribute("aria-haspopup", "dialog");
    for (const close of [
      () => userEvent.click(page.getByRole("button", { name: "Done" })),
      () => userEvent.keyboard("{Escape}"),
    ]) {
      await userEvent.click(ask());
      await expect.element(dialog()).toBeVisible();
      await close();
      await expect.element(dialog()).not.toBeInTheDocument();
      await expect.element(ask()).toHaveFocus();
    }
  });

  test.each([
    [
      "inside the sheet",
      (close: () => void) => (
        <Sheet isOpen onOpenChange={close} title="Log water">
          <Own />
        </Sheet>
      ),
    ],
    ["above the sheet", (close: () => void) => <Above onOpenChange={close} />],
  ])("with its state %s, it unfolds in place and Escape stays the sheet's", async (_, render) => {
    let closed = false;
    await renderInRouter(render(() => (closed = true)));
    const panel = await found(() => document.querySelector<HTMLElement>("[data-probe]"));
    expect(panel.inert).toBe(true);
    await expect.element(ask()).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(ask());
    await expect.element(ask()).toHaveAttribute("aria-expanded", "true");
    expect(ask().element().getAttribute("aria-controls")).toBe(panel.id);
    await expect.element(page.getByRole("group", { name: "Counting water" })).toBeVisible();
    await expect.element(content()).toBeVisible();
    expect(panel.inert).toBe(false);
    expect(document.querySelector("dialog[open]")).toBeNull();
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => closed).toBe(true);
  });
});

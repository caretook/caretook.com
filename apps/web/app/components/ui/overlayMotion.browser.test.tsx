import { useState } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";

import { renderInRouter } from "../../../test/device";
import { ChoiceDialog, ConfirmDialog, Menu, Popover } from "./index";

// Overlay motion (240 ms, B-613): menus, popovers and the
// native modal dialogs fade in and out on `--motion`, with no scale; under
// "reduce motion" nothing animates and each is gone at once (toasts:
// Toast.browser.test.tsx).
// Reduced motion is emulated from this file (Chrome DevTools), reset after
// each test.

/** Chrome DevTools, for media emulation (Vitest types the session loosely). */
const devtools = () => cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> };
const reduceMotion = () =>
  devtools().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });

afterEach(async () => {
  await devtools().send("Emulation.setEmulatedMedia", { features: [] });
});

const MOTIONS = [
  { motion: "on", setup: async () => {} },
  { motion: "reduced", setup: reduceMotion },
] as const;

const seconds = (list: string) => list.split(",").map((s) => parseFloat(s));
/** The longest transition or animation computed on an element (or its pseudo-element). */
const longest = (el: Element, pseudo?: string) => {
  const style = getComputedStyle(el, pseudo);
  return Math.max(...seconds(style.transitionDuration), ...seconds(style.animationDuration));
};
const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
const active = () => document.activeElement;

/**
 * Watch `el` as it closes: when its exit starts (`data-exiting`) and when it
 * leaves the DOM.
 */
function watchExit(el: Element) {
  const seen: {
    exitAt?: number;
    removedAt?: number;
  } = {};
  const observer = new MutationObserver(() => {
    if (seen.exitAt === undefined && el.hasAttribute("data-exiting")) {
      seen.exitAt = performance.now();
    }
    if (seen.removedAt === undefined && !el.isConnected) {
      seen.removedAt = performance.now();
      observer.disconnect();
    }
  });
  observer.observe(document.body, { subtree: true, childList: true, attributes: true });
  return seen;
}

/** The overlay's own box around its content (React Aria's popover). */
const parentOf = (el: Element) => {
  const parent = el.parentElement;
  if (!parent) throw new Error("no parent");
  return parent;
};

const ITEMS = [{ id: "edit", label: "Edit", onAction: () => undefined }];

describe("Menu and Popover fade", () => {
  test("a menu and a popover stay for their fade-out on close, then leave the DOM; focus returns to the popover's button", async () => {
    const { screen } = await renderInRouter(
      <>
        <Menu label="Note actions" variant="secondary" items={ITEMS}>
          ⋯
        </Menu>
        <Popover label="Change the time" dialogLabel="When" trigger="4:40 PM">
          <p>Pick a time</p>
        </Popover>
      </>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Note actions" }));
    const menu = page.getByRole("menu");
    await expect.element(menu).toBeVisible();
    const popover = menu.element().parentElement!;
    await expect.poll(() => getComputedStyle(popover).opacity).toBe("1");
    const menuExit = watchExit(popover);
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => document.querySelector('[role="menu"]')).toBeNull();
    expect(menuExit.exitAt).toBeDefined();

    const trigger = screen.getByRole("button", { name: "Change the time" });
    await userEvent.click(trigger);
    const dialog = page.getByRole("dialog", { name: "When" });
    await expect.element(dialog).toBeVisible();
    const panel = dialog.element().parentElement!;
    await expect.poll(() => getComputedStyle(panel).opacity).toBe("1");
    const exit = watchExit(panel);
    await userEvent.keyboard("{Escape}");
    await expect.element(dialog).not.toBeInTheDocument();
    expect(exit.exitAt).toBeDefined();
    await expect.poll(active).toBe(trigger.element());
  });

  test("held hidden before its reveal, a panel starts no fade (an exit waiting on one would never finish)", () => {
    // React Aria hides a popover with inline styles until it is placed (on a
    // touch device, for two frames or more), then cancels any transition on
    // it. A close in that window would wait on the cancelled fade forever,
    // leaving an invisible panel that takes taps (B-547).
    const panel = document.createElement("div");
    panel.className = "motion-overlay";
    document.body.append(panel);
    expect(getComputedStyle(panel).opacity).toBe("1");
    panel.style.setProperty("opacity", "0");
    panel.style.setProperty("clip-path", "inset(50%)");
    expect(panel.getAnimations()).toEqual([]);
    panel.remove();
  });

  test("with reduced motion, a menu and a popover have no transition or animation and are gone in the next frame", async () => {
    await reduceMotion();
    const { screen } = await renderInRouter(
      <>
        <Menu label="Note actions" variant="secondary" items={ITEMS}>
          ⋯
        </Menu>
        <Popover label="Change the time" dialogLabel="When" trigger="4:40 PM">
          <p>Pick a time</p>
        </Popover>
      </>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Note actions" }));
    const menu = page.getByRole("menu");
    await expect.element(menu).toBeVisible();
    expect(longest(parentOf(menu.element()))).toBe(0);
    await userEvent.keyboard("{Escape}");
    await nextFrame();
    expect(document.querySelector('[role="menu"]')).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Change the time" }));
    const dialog = page.getByRole("dialog", { name: "When" });
    await expect.element(dialog).toBeVisible();
    expect(longest(parentOf(dialog.element()))).toBe(0);
    await userEvent.keyboard("{Escape}");
    await nextFrame();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
});

function ConfirmFromMenu() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Menu
        label="Actions for Slept well"
        variant="secondary"
        items={[{ id: "delete", label: "Delete", onAction: () => setOpen(true) }]}
      >
        ⋯
      </Menu>
      <ConfirmDialog
        open={open}
        title="Delete this note?"
        confirmLabel="Delete"
        onConfirm={() => setOpen(false)}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

describe.each(MOTIONS)("a confirm opened from a menu item (motion $motion)", ({ setup }) => {
  test("opens after the menu has gone; on Cancel focus is back on the menu's button", async () => {
    await setup();
    const { screen } = await renderInRouter(<ConfirmFromMenu />);
    const trigger = screen.getByRole("button", { name: "Actions for Slept well" });
    await userEvent.click(trigger);
    await userEvent.click(page.getByRole("menuitem", { name: "Delete" }));
    const native = () => document.querySelector("dialog")!;
    await expect.poll(() => native().open).toBe(true);
    expect(document.querySelector('[role="menu"]')).toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Cancel" }));
    await expect.poll(() => native().open).toBe(false);
    await expect.poll(active).toBe(trigger.element());
  });
});

function Dialogs({ onClose }: { onClose: (which: string) => void }) {
  const [open, setOpen] = useState<"confirm" | "choice" | null>(null);
  const close = (which: "confirm" | "choice") => {
    onClose(which);
    setOpen(null);
  };
  return (
    <>
      <button type="button" onClick={() => setOpen("confirm")}>
        Delete note
      </button>
      <button type="button" onClick={() => setOpen("choice")}>
        Delete todo
      </button>
      <ConfirmDialog
        open={open === "confirm"}
        title="Delete this note?"
        confirmLabel="Delete"
        onConfirm={() => close("confirm")}
        onClose={() => close("confirm")}
      />
      <ChoiceDialog
        open={open === "choice"}
        title="Delete this repeating todo?"
        message="Skip this one, or delete it and stop repeating."
        cancelLabel="Cancel"
        choices={[{ id: "skip", label: "Skip this one", tone: "primary" }]}
        onChoose={() => setOpen(null)}
        onClose={() => close("choice")}
      />
    </>
  );
}

const DIALOGS = [
  { name: "ConfirmDialog", opener: "Delete note", title: "Delete this note?", which: "confirm" },
  { name: "ChoiceDialog", opener: "Delete todo", title: "Delete this repeating todo?", which: "choice" },
] as const;

describe.each(DIALOGS)("$name's fade", ({ opener, title, which }) => {
  const openIt = async (onClose: (which: string) => void) => {
    const { screen } = await renderInRouter(<Dialogs onClose={onClose} />);
    await userEvent.click(screen.getByRole("button", { name: opener }));
    const dialog = page.getByRole("dialog", { name: title });
    await expect.element(dialog).toBeVisible();
    const native = dialog.element() as HTMLDialogElement;
    await expect.poll(() => native.open).toBe(true);
    return { native, box: native.querySelector(".modal-box")! };
  };

  test("with motion on: Escape closes only it, onClose once", async () => {
    const onClose = vi.fn();
    const parentKeys: string[] = [];
    const listen = (e: KeyboardEvent) => void parentKeys.push(e.key);
    document.body.addEventListener("keydown", listen);
    try {
      const { native } = await openIt(onClose);
      await userEvent.keyboard("{Escape}");
      await expect.poll(() => native.open).toBe(false);
      expect(parentKeys).not.toContain("Escape");
      await expect.poll(() => onClose.mock.calls.length).toBe(1);
      expect(onClose).toHaveBeenCalledWith(which);
      // It has faded out: hidden, and out of the accessibility tree.
      await expect.poll(() => getComputedStyle(native).visibility).toBe("hidden");
      expect(onClose).toHaveBeenCalledOnce();
    } finally {
      document.body.removeEventListener("keydown", listen);
    }
  });

  test("with reduced motion: no transition on the dialog, its box or its backdrop; it closes at once", async () => {
    await reduceMotion();
    const onClose = vi.fn();
    const { native, box } = await openIt(onClose);
    expect(longest(native)).toBe(0);
    expect(longest(native, "::backdrop")).toBe(0);
    expect(longest(box)).toBe(0);
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => native.open).toBe(false);
    await nextFrame();
    expect(getComputedStyle(native).visibility).toBe("hidden");
    expect(onClose).toHaveBeenCalledOnce();
  });
});

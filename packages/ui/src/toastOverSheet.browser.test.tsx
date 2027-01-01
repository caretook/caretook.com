import type { ComponentProps, ReactNode } from "react";

import { useState } from "react";
import { describe, expect, test, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";

import { renderInRouter } from "../test/render";
import { found } from "../test/found";
import { getByCss } from "../test/locators";
import { clearToasts, ConfirmDialog, dismissToast, Menu, Sheet, toast, ToastRegion } from "./index";

// A toast over an open sheet (B-1325): it shows above the sheet, its buttons
// take real presses (Playwright's, which refuse a covered target) and keys,
// and using it neither closes the sheet nor asks about its changes.

const devtools = () => cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> };

type Placement = NonNullable<ComponentProps<typeof Sheet>["placement"]>;

const MESSAGE = "Tag removed";
const it = () => page.getByRole("alertdialog", { name: MESSAGE });
const inToast = (name: string) => it().getByRole("button", { name });
const overlay = () => document.querySelector<HTMLElement>('[data-sheet="overlay"]');
const panel = () => document.querySelector<HTMLElement>('[data-sheet="panel"]');
const region = () => document.querySelector<HTMLElement>("[data-toast-region]");
const asked = () => document.querySelector("dialog[open]") !== null;
const sheet = () => page.getByRole("dialog", { name: "Edit" });
const field = () => page.getByRole("textbox", { name: "Name" });
const shows = () => expect.poll(() => overlay() && getComputedStyle(overlay()!).opacity).toBe("1");

/** The region's box and whether anything covers the toast's middle. */
const onTop = () => {
  const box = document.querySelector("[data-toast]")?.getBoundingClientRect();
  if (!box) return false;
  const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  return hit?.closest("[data-toast]") != null;
};

function Harness({
  placement,
  lines = 1,
  bar = false,
}: {
  placement: Placement;
  lines?: number;
  bar?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open the sheet
      </button>
      {bar && <div data-tab-bar="" />}
      <ToastRegion />
      <Sheet guardChanges isOpen={open} onOpenChange={setOpen} title="Edit" placement={placement}>
        <form>
          <label>
            Name <input name="name" defaultValue="Fictional name" />
          </label>
          {Array.from({ length: lines }, (_, i) => (
            <p key={i}>A fictional line</p>
          ))}
          <Menu
            label="More"
            menuLabel="More"
            items={[{ id: "one", label: "A choice", onAction: () => undefined }]}
          >
            More
          </Menu>
          <button type="button" onClick={() => setConfirming(true)}>
            Delete
          </button>
        </form>
        <ConfirmDialog
          open={confirming}
          title="Delete this?"
          confirmLabel="Yes, delete"
          onConfirm={() => setConfirming(false)}
          onClose={() => setConfirming(false)}
        />
      </Sheet>
    </>
  );
}

const showToast = (undo: () => void = () => undefined) => toast({ message: MESSAGE, undo, timeout: null });

/** The sheet open, changed, with the toast queued with it already open or before it opened. */
async function open(
  placement: Placement,
  when: "open" | "before" = "open",
  { undo, lines, bar }: { undo?: () => void; lines?: number; bar?: boolean } = {},
) {
  await renderInRouter(<Harness placement={placement} lines={lines} bar={bar} />, {
    width: 420,
    height: 900,
  });
  if (when === "before") {
    showToast(undo);
    await expect.element(it()).toBeVisible();
  }
  await userEvent.click(page.getByRole("button", { name: "Open the sheet" }));
  await expect.element(sheet()).toBeVisible();
  await shows();
  await userEvent.fill(field(), "Changed");
  if (when === "open") showToast(undo);
  await expect.element(it()).toBeVisible();
}

async function keptOpen() {
  expect(asked()).toBe(false);
  await expect.element(sheet()).toBeVisible();
  await shows();
  expect(overlay()?.hasAttribute("data-closing")).toBe(false);
  await expect.element(field()).toHaveValue("Changed");
}

const CASES = [
  { placement: "full", when: "open" },
  { placement: "center", when: "before" },
] as const;

describe.each(CASES)("a $placement sheet, the toast queued $when", ({ placement, when }) => {
  test("a real press on Undo undoes once; the sheet and what was typed stay, and focus goes back", async () => {
    const undo = vi.fn();
    await open(placement, when, { undo });
    expect(onTop()).toBe(true);
    await userEvent.click(inToast("Undo"));
    await expect.poll(region).toBeNull();
    expect(undo).toHaveBeenCalledOnce();
    await keptOpen();
    await expect.element(field()).toHaveFocus();
    // The caret to the end, set directly: on macOS Playwright's End scrolls instead.
    const input = field().element() as HTMLInputElement;
    input.setSelectionRange(input.value.length, input.value.length);
    await userEvent.keyboard(" again");
    await expect.element(field()).toHaveValue("Changed again");
  });
});

describe("a full sheet, the toast queued open", () => {
  const placement = "full";
  const when = "open";

  test("it is announced and neither hidden nor inert; a real press on the x dismisses it; the sheet stays", async () => {
    await open(placement, when);
    await expect.element(it().getByRole("alert")).toBeVisible();
    expect(region()?.closest('[inert], [aria-hidden="true"]')).toBeNull();
    expect(region()?.querySelector("[inert]")).toBeNull();
    await userEvent.click(inToast("Dismiss"));
    await expect.poll(region).toBeNull();
    await keptOpen();
    await expect.element(field()).toHaveFocus();
  });

  test("F6 goes to it and Tab through it, Enter on Undo acts, and focus goes back", async () => {
    const undo = vi.fn();
    await open(placement, when, { undo });
    await userEvent.keyboard("{F6}");
    await expect.poll(() => region()?.contains(document.activeElement)).toBe(true);
    for (let i = 0; i < 3 && document.activeElement?.textContent !== "Undo"; i++)
      await userEvent.keyboard("{Tab}");
    await expect.element(inToast("Undo")).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect.poll(region).toBeNull();
    expect(undo).toHaveBeenCalledOnce();
    await keptOpen();
    await expect.element(field()).toHaveFocus();
  });
});

describe("a toast over a sheet", () => {
  test("a touch on Undo acts and leaves the sheet", async () => {
    const undo = vi.fn();
    await open("center", "open", { undo });
    const box = inToast("Undo").element().getBoundingClientRect();
    const frame = window.frameElement?.getBoundingClientRect();
    const scale = frame ? frame.width / window.innerWidth : 1;
    const point = {
      x: (frame?.left ?? 0) + (box.left + box.width / 2) * scale,
      y: (frame?.top ?? 0) + (box.top + box.height / 2) * scale,
    };
    await devtools().send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
    await devtools().send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(region).toBeNull();
    expect(undo).toHaveBeenCalledOnce();
    await keptOpen();
  });

  test("a second tap while it fades doesn't reach the backdrop", async () => {
    const undo = vi.fn();
    await open("center", "open", { undo });
    await userEvent.dblClick(inToast("Undo"));
    expect(undo).toHaveBeenCalledOnce();
    await keptOpen();
  });

  test("under reduced motion focus goes back too", async () => {
    await devtools().send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
    try {
      await open("full");
      await userEvent.click(inToast("Undo"));
      await expect.poll(region).toBeNull();
      await keptOpen();
      await expect.element(field()).toHaveFocus();
    } finally {
      await devtools().send("Emulation.setEmulatedMedia", { features: [] });
    }
  });

  test("focus goes to the sheet when what had it is gone or outside the sheet", async () => {
    await open("full", "before");
    const input = field().element() as HTMLInputElement;
    (inToast("Undo").element() as HTMLElement).focus();
    input.disabled = true;
    await userEvent.keyboard("{Enter}");
    await expect.poll(region).toBeNull();
    await expect.poll(() => panel()?.contains(document.activeElement)).toBe(true);
    input.disabled = false;
    await keptOpen();
  });

  test("Escape in the sheet afterwards still closes it, by way of the question", async () => {
    await open("full");
    await userEvent.click(inToast("Undo"));
    await expect.poll(region).toBeNull();
    await expect.poll(() => panel()?.contains(document.activeElement)).toBe(true);
    await userEvent.keyboard("{Escape}");
    await expect.poll(asked).toBe(true);
  });

  test("a press outside both and Escape in the sheet still close it, with the toast showing", async () => {
    await renderInRouter(<Harness placement="center" />);
    await userEvent.click(page.getByRole("button", { name: "Open the sheet" }));
    await shows();
    showToast();
    await expect.element(it()).toBeVisible();
    await userEvent.click(page.elementLocator(await found(overlay)), { position: { x: 4, y: 4 } });
    await expect.poll(overlay).toBeNull();
    await expect.element(it()).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Open the sheet" }));
    await shows();
    await userEvent.keyboard("{Escape}");
    await expect.poll(overlay).toBeNull();
    await expect.element(it()).toBeVisible();
  });

  test("a newer toast shows over the sheet too", async () => {
    await open("full");
    toast({ message: "Dose logged", timeout: null });
    const newer = page.getByRole("alertdialog", { name: "Dose logged" });
    await userEvent.click(newer.getByRole("button", { name: "Dismiss" }));
    await userEvent.click(inToast("Undo"));
    await expect.poll(region).toBeNull();
    await keptOpen();
  });

  test("a menu opened in the sheet is above the toast, a confirm too and the toast inert to it", async () => {
    await open("full");
    const layer = Number(getComputedStyle(await found(region)).zIndex);
    expect(layer).toBeGreaterThan(Number(getComputedStyle(await found(overlay)).zIndex));
    await userEvent.click(sheet().getByRole("button", { name: "More" }));
    const menu = await found(() => document.querySelector('[role="menu"]'));
    const popover = await found(() => menu.closest<HTMLElement>("[data-trigger]"));
    expect(Number(getComputedStyle(popover).zIndex)).toBeGreaterThan(layer);
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => document.querySelector('[role="menu"]')).toBeNull();

    await userEvent.click(sheet().getByRole("button", { name: "Delete" }));
    await expect.poll(asked).toBe(true);
    expect(onTop()).toBe(false);
  });

  test.each([800])("at %i wide it sits where it does on the page", async (width) => {
    await renderInRouter(<Harness placement="full" />, { width });
    showToast();
    await expect.element(it()).toBeVisible();
    const place = () => {
      const box = region()?.getBoundingClientRect();
      return box && [box.left, box.bottom, box.width];
    };
    const before = place();
    await userEvent.click(page.getByRole("button", { name: "Open the sheet" }));
    await shows();
    expect(place()).toEqual(before);
    expect(onTop()).toBe(true);
  });

  test.each([false, true])(
    "on a phone the end of a full sheet scrolls clear of it (tab bar: %s)",
    async (bar) => {
      await open("full", "open", { lines: 60, bar });
      const el = await found(panel);
      // The end room is written by the stack's resize observer, a frame after the toast shows.
      await expect
        .poll(() => parseFloat(document.documentElement.style.getPropertyValue("--toast-height")))
        .toBeGreaterThan(0);
      el.scrollTop = el.scrollHeight;
      const last = sheet().getByRole("button", { name: "Delete" }).element().getBoundingClientRect();
      const box = (await found(() => document.querySelector("[data-toast]"))).getBoundingClientRect();
      expect(last.bottom).toBeLessThanOrEqual(box.top);
    },
  );

  test("with no sheet open it keeps its layer under sheets, and takes it back when one closes", async () => {
    await open("full");
    const raised = getComputedStyle(await found(region)).zIndex;
    clearToasts();
    showToast();
    await userEvent.click(sheet().getByRole("button", { name: "Close" }));
    await expect.poll(asked).toBe(true);
    await userEvent.click(page.getByRole("button", { name: "Discard" }));
    await expect.poll(overlay).toBeNull();
    expect(getComputedStyle(await found(region)).zIndex).toBe("40");
    expect(raised).not.toBe("40");
  });

  test("dismissed by code with focus elsewhere in the sheet, focus doesn't move", async () => {
    await open("full", "before");
    (sheet().getByRole("button", { name: "Delete" }).element() as HTMLElement).focus();
    clearToasts();
    const id = showToast();
    await expect.element(it()).toBeVisible();
    dismissToast(id);
    await expect.poll(region).toBeNull();
    await expect.element(sheet().getByRole("button", { name: "Delete" })).toHaveFocus();
    expect(getByCss('[data-sheet="panel"]').element().contains(document.activeElement)).toBe(true);
  });
});

/** Two sheets, the second opened from the first. */
function TwoSheets() {
  const [open, setOpen] = useState(0);
  const sheetAt = (at: number, title: string, children: ReactNode) => (
    <Sheet isOpen={open >= at} onOpenChange={(on) => !on && setOpen(at - 1)} title={title} placement="center">
      {children}
    </Sheet>
  );
  return (
    <>
      <button type="button" onClick={() => setOpen(1)}>
        Open the sheet
      </button>
      <ToastRegion />
      {sheetAt(
        1,
        "Lower",
        <button type="button" onClick={() => setOpen(2)}>
          Open another
        </button>,
      )}
      {sheetAt(2, "Upper", <p>A fictional line</p>)}
    </>
  );
}

// The lower sheet hides what comes to the page after it, but for what React Aria marks: it never saw a region come
// that first showed over the upper one, so a toast in it was hidden and inert once the upper one had closed.
test("a toast's Undo works over two sheets, and over the lower one once the upper has closed", async () => {
  await renderInRouter(<TwoSheets />);
  await userEvent.click(page.getByRole("button", { name: "Open the sheet" }));
  await userEvent.click(page.getByRole("button", { name: "Open another" }));
  const upper = page.getByRole("dialog", { name: "Upper" });
  await expect.element(upper).toBeVisible();
  const first = vi.fn();
  showToast(first);
  await expect.element(it()).toBeVisible();
  toast({ message: "Dose logged", timeout: null });
  await userEvent.click(inToast("Undo"));
  expect(first).toHaveBeenCalledOnce();

  await userEvent.click(upper.getByRole("button", { name: "Close" }));
  await expect.element(upper).not.toBeInTheDocument();
  const second = vi.fn();
  showToast(second);
  await expect.element(it()).toBeVisible();
  await userEvent.click(inToast("Undo"));
  expect(second).toHaveBeenCalledOnce();
  await expect.element(page.getByRole("dialog", { name: "Lower" })).toBeVisible();
});

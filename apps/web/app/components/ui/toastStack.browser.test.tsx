import { afterEach, describe, expect, test, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";

import { renderInRouter, renderWithDevice } from "../../../test/device";
import { TEST_GROUP } from "../../../test/fixtures";
import { fixClock, found } from "../../../test/found";
import { getByCss } from "../../../test/locators";
import { dismissToast, Sheet, toast, TOAST_TIMEOUT, ToastRegion, UNDO_TOAST_TIMEOUT } from "./index";

// Several toasts at once: the newest three, each its own actions and time, the
// rest waiting; and on a phone, the stack beside the tab bar, Jot and a sheet.

const devtools = () => cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> };
const reduceMotion = () =>
  devtools().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
afterEach(async () => {
  await devtools().send("Emulation.setEmulatedMedia", { features: [] });
});

const shown = (name: string) => page.getByRole("alertdialog", { name, exact: true });
const press = (name: string, button: string) =>
  userEvent.click(shown(name).getByRole("button", { name: button }));
const field = () => page.getByRole("textbox", { name: "Note" });
const all = () => [...document.querySelectorAll<HTMLElement>("[data-toast]")];
const names = () => all().map((el) => el.querySelector('[role="alert"]')?.textContent);
const region = () => document.querySelector<HTMLElement>("[data-toast-region]");
const rect = (el: Element) => el.getBoundingClientRect();
const still = (...messages: string[]) => messages.map((message) => toast({ message, timeout: null }));

async function open() {
  await renderInRouter(
    <>
      <label>
        Note <input name="note" />
      </label>
      <ToastRegion />
    </>,
  );
  await userEvent.hover(field());
}

describe("several toasts", () => {
  test("two, then three show together, each with its own Undo, which takes back only its own", async () => {
    await open();
    const undos = { A: vi.fn(), B: vi.fn(), C: vi.fn() };
    const calls = () => Object.values(undos).map((undo) => undo.mock.calls.length);
    toast({ message: "A", undo: undos.A });
    toast({ message: "B", undo: undos.B });
    await expect.poll(names).toEqual(["B", "A"]);
    const read = () => ["A", "B"].map((name) => rect(shown(name).element()).top);
    const before = read();
    toast({ message: "C", undo: undos.C });
    await expect.poll(names).toEqual(["C", "B", "A"]);
    // A newer one moves none of those shown.
    expect(read()).toEqual(before);
    await press("A", "Undo");
    await expect.poll(names).toEqual(["C", "B"]);
    expect(calls()).toEqual([1, 0, 0]);
    await press("C", "Undo");
    await expect.poll(names).toEqual(["B"]);
    expect(calls()).toEqual([1, 0, 1]);
    await press("B", "Undo");
    await expect.poll(region).toBeNull();
    expect(calls()).toEqual([1, 1, 1]);
  });

  test("a fourth shows the newest three; the waiting one comes back with its full time; a plain one stays 10 s and one with Undo 20 s, whatever comes after", async () => {
    await open();
    fixClock();
    toast({ message: "A", undo: () => {} });
    await expect.poll(names).toEqual(["A"]);
    await vi.advanceTimersByTimeAsync(UNDO_TOAST_TIMEOUT - 1000);
    const [b, c, d] = still("B", "C", "D");
    await expect.poll(names).toEqual(["D", "C", "B"]);
    await vi.advanceTimersByTimeAsync(UNDO_TOAST_TIMEOUT);
    dismissToast(b ?? "");
    await expect.poll(names).toEqual(["D", "C", "A"]);
    await vi.advanceTimersByTimeAsync(UNDO_TOAST_TIMEOUT - 1000);
    expect(shown("A").element().hasAttribute("data-exiting")).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    await expect.poll(names).toEqual(["D", "C"]);

    // A plain one stays 10 s and one with Undo 20 s, whatever comes after.
    expect([TOAST_TIMEOUT, UNDO_TOAST_TIMEOUT]).toEqual([10_000, 20_000]);
    dismissToast(c ?? "");
    dismissToast(d ?? "");
    await vi.advanceTimersByTimeAsync(1000);
    await expect.poll(names).toEqual([]);
    toast({ message: "Undoable", undo: () => {} });
    await expect.poll(names).toEqual(["Undoable"]);
    await vi.advanceTimersByTimeAsync(5_000);
    toast({ message: "Plain" });
    await expect.poll(names).toEqual(["Plain", "Undoable"]);
    await vi.advanceTimersByTimeAsync(9_000);
    expect(all().some((el) => el.hasAttribute("data-exiting"))).toBe(false);
    await vi.advanceTimersByTimeAsync(1_000);
    await expect.poll(names).toEqual(["Undoable"]);
    await vi.advanceTimersByTimeAsync(5_000);
    await expect.poll(names).toEqual([]);
  });

  test("closed at once under reduced motion, they go at once", async () => {
    await reduceMotion();
    await open();
    const ids = still("A", "B", "C");
    await expect.poll(names).toEqual(["C", "B", "A"]);
    ids.forEach(dismissToast);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(region()).toBeNull();
  });

  test("one fading out takes no place: replacing the newest of three hides neither of the others", async () => {
    await open();
    const [, , c] = still("A", "B", "C");
    await expect.poll(names).toEqual(["C", "B", "A"]);
    const others = all().slice(1);
    dismissToast(c ?? "");
    still("D");
    await expect.poll(names).toEqual(["D", "B", "A"]);
    expect(others.every((el) => el.isConnected)).toBe(true);
  });

  test("hovering one pauses them all, and one that comes meanwhile", async () => {
    await open();
    fixClock();
    toast({ message: "A" });
    await userEvent.hover(shown("A"));
    toast({ message: "B" });
    await expect.poll(names).toEqual(["B", "A"]);
    await vi.advanceTimersByTimeAsync(3 * TOAST_TIMEOUT);
    expect(names()).toEqual(["B", "A"]);
    expect(all().some((el) => el.hasAttribute("data-exiting"))).toBe(false);
    await userEvent.hover(field());
    // Leaving and coming back leaves no second timer running.
    await userEvent.hover(shown("A"));
    await vi.advanceTimersByTimeAsync(3 * TOAST_TIMEOUT);
    expect(all().some((el) => el.hasAttribute("data-exiting"))).toBe(false);
    await userEvent.hover(field());
    await vi.advanceTimersByTimeAsync(TOAST_TIMEOUT);
    await expect.poll(names).toEqual([]);
  });

  test("only the newest nudge shows, but a first one before it; the others wait", async () => {
    await open();
    toast({ message: "Nudge 1", nudge: true, timeout: null });
    const second = toast({ message: "Nudge 2", nudge: true, timeout: null });
    await expect.poll(names).toEqual(["Nudge 2"]);
    const first = toast({ message: "First", nudge: "first", timeout: null });
    const third = toast({ message: "Nudge 3", nudge: true, timeout: null });
    await expect.poll(names).toEqual(["First"]);
    dismissToast(first);
    await expect.poll(names).toEqual(["Nudge 3"]);
    dismissToast(third);
    dismissToast(second);
    await expect.poll(names).toEqual(["Nudge 1"]);
  });

  test("a nudge waits while another toast is up, and returns with its full time", async () => {
    await open();
    fixClock();
    toast({ message: "Nudge", nudge: true, timeout: 5000 });
    await expect.poll(names).toEqual(["Nudge"]);
    await vi.advanceTimersByTimeAsync(4000);
    const saved = toast({ message: "Saved", timeout: null });
    await expect.poll(names).toEqual(["Saved"]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(names()).toEqual(["Saved"]);
    // A nudge that comes meanwhile waits too.
    const later = toast({ message: "Later", nudge: true, timeout: null });
    expect(names()).toEqual(["Saved"]);
    dismissToast(later);
    dismissToast(saved);
    // It had 1 s left when hidden; it returns with all 5 s.
    await expect.poll(names).toEqual(["Nudge"]);
    await vi.advanceTimersByTimeAsync(4000);
    expect(names()).toEqual(["Nudge"]);
    await vi.advanceTimersByTimeAsync(1500);
    await expect.poll(names).toEqual([]);
  });

  test("a nudge is small: a one-line message is at most 72 px tall, its x and button no smaller", async () => {
    await page.viewport(390, 800);
    await open();
    const action = { label: "Open", onAction: () => {} };
    const sizeOf = (name: string, button: string) => {
      const box = rect(shown(name).getByRole("button", { name: button }).element());
      return [box.width, box.height];
    };
    const nudge = toast({ message: "Add a note", nudge: true, timeout: null, action });
    await expect.poll(names).toEqual(["Add a note"]);
    const small = rect(shown("Add a note").element()).height;
    const nudged = { x: sizeOf("Add a note", "Dismiss"), open: sizeOf("Add a note", "Open") };
    dismissToast(nudge);
    await expect.poll(names).toEqual([]);
    toast({ message: "Plain", timeout: null, action });
    await expect.poll(names).toEqual(["Plain"]);
    expect(small).toBeLessThanOrEqual(72);
    expect(small).toBeLessThan(rect(shown("Plain").element()).height);
    expect(nudged.x[0]).toBeGreaterThanOrEqual(sizeOf("Plain", "Dismiss")[0]!);
    expect(nudged.x[1]).toBeGreaterThanOrEqual(sizeOf("Plain", "Dismiss")[1]!);
    expect(nudged.open[0]).toBeGreaterThanOrEqual(sizeOf("Plain", "Open")[0]!);
    expect(nudged.open[1]).toBeGreaterThanOrEqual(sizeOf("Plain", "Open")[1]!);
  });

  test("focus: back to the field it came from, the others' time running on", async () => {
    await open();
    fixClock();
    await userEvent.click(field());
    toast({ message: "A" });
    toast({ message: "B", timeout: null });
    await expect.poll(names).toEqual(["B", "A"]);
    (shown("B").getByRole("button", { name: "Dismiss" }).element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await expect.poll(names).toEqual(["A"]);
    await expect.element(field()).toHaveFocus();
    await vi.advanceTimersByTimeAsync(TOAST_TIMEOUT);
    await expect.poll(names).toEqual([]);
  });

  test.each([false, true])(
    "focus with nowhere to go back to: the next toast, by keyboard (reduced motion: %s)",
    async (reduced) => {
      if (reduced) await reduceMotion();
      await renderInRouter(<ToastRegion />);
      still("A", "B");
      await expect.poll(names).toEqual(["B", "A"]);
      await userEvent.keyboard("{Tab}{Tab}");
      await expect.element(shown("B").getByRole("button", { name: "Dismiss" })).toHaveFocus();
      await userEvent.keyboard("{Enter}");
      await expect.poll(names).toEqual(["A"]);
      await expect.element(shown("A")).toHaveFocus();
    },
  );

  test("one with focus sent back to wait gives its focus back", async () => {
    await open();
    await userEvent.click(field());
    still("A", "B", "C");
    await expect.poll(names).toEqual(["C", "B", "A"]);
    (shown("A").getByRole("button", { name: "Dismiss" }).element() as HTMLElement).focus();
    still("D");
    await expect.poll(names).toEqual(["D", "C", "B"]);
    await expect.element(field()).toHaveFocus();
  });

  test("F6 goes to the stack, and Enter on an x there back to the field", async () => {
    await open();
    await userEvent.click(field());
    still("A", "B");
    await expect.poll(names).toEqual(["B", "A"]);
    await userEvent.keyboard("{F6}");
    await expect.poll(() => region()?.contains(document.activeElement)).toBe(true);
    await userEvent.keyboard("{Tab}{Tab}");
    await expect.element(shown("B").getByRole("button", { name: "Dismiss" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect.element(field()).toHaveFocus();
  });
});

describe("a stack on a phone", () => {
  const LONG = "Want help setting up the care group, so that everyone knows where things are? ";

  test.each([320])("at %i it leaves the tab bar and Jot uncovered", async (width) => {
    await renderWithDevice({
      route: {
        path: "/app/groups/:groupId/*",
        id: "screen",
        module: { default: () => <div style={{ height: 1500 }} /> },
      },
      url: `/app/groups/${TEST_GROUP.id}/timeline`,
      frame: true,
      width,
    });
    const jot = await found(() => document.querySelector("[data-tab-bar-jot]"));
    const bar = await found(() => document.querySelector("nav[data-tab-bar]"));
    still(`${LONG}1`, `${LONG}2`, `${LONG}3`);
    await expect.poll(() => all().length).toBe(3);
    const bottom = rect(await found(region)).bottom;
    expect(bottom).toBeLessThanOrEqual(rect(jot).top + 0.5);
    expect(bottom).toBeLessThanOrEqual(rect(bar).top);
  });

  const inView = async (name: string) => {
    const button = shown(name).getByRole("button", { name: "Dismiss" }).element() as HTMLElement;
    button.focus();
    const r = rect(button);
    const box = rect(await found(region));
    expect(r.top, name).toBeGreaterThanOrEqual(box.top);
    expect(r.bottom, name).toBeLessThanOrEqual(box.bottom);
    expect(box.top).toBeGreaterThanOrEqual(0);
  };

  test("three too tall for a short phone with the keyboard up scroll, each reachable", async () => {
    await reduceMotion();
    await renderInRouter(<ToastRegion />, { width: 320, height: 568 });
    const viewport = window.visualViewport!;
    const height = vi.spyOn(viewport, "height", "get").mockReturnValue(innerHeight - 260);
    try {
      const messages = ["1", "2", "3"].map((n) => LONG.repeat(2) + n);
      still(...messages);
      await expect.poll(() => all().length).toBe(3);
      const el = await found(region);
      expect(innerHeight - rect(el).bottom).toBeGreaterThanOrEqual(260);
      expect(el.scrollHeight).toBeGreaterThan(el.clientHeight);
      for (const message of messages) await inView(message);
    } finally {
      height.mockRestore();
    }
  });

  const CASES = [
    { placement: "full", height: 568, bar: true },
    { placement: "center", height: 900, bar: false },
  ] as const;
  test.each(CASES)(
    "a $placement sheet's Save is uncovered at $height high (tab bar: $bar)",
    async ({ placement, height, bar }) => {
      await reduceMotion();
      await renderInRouter(
        <>
          {bar && <div data-tab-bar="" />}
          <ToastRegion />
          <Sheet isOpen onOpenChange={() => {}} title="Edit" placement={placement}>
            <div style={{ height: 400 }} />
            <button type="button">Save</button>
          </Sheet>
        </>,
        { width: 420, height },
      );
      const save = await found(() =>
        [...document.querySelectorAll("button")].find((b) => b.textContent === "Save"),
      );
      const panel = await found(() => document.querySelector('[data-sheet="panel"]'));
      still(`${LONG}1`, `${LONG}2`, `${LONG}3`);
      await expect.poll(() => all().length).toBe(3);
      await expect
        .poll(() => {
          panel.scrollTop = panel.scrollHeight;
          return rect(all()[0]!).top - rect(save).bottom;
        })
        .toBeGreaterThanOrEqual(0);
      expect(rect(save).top).toBeGreaterThanOrEqual(rect(panel).top);
    },
  );

  test("a centred sheet the stack doesn't reach stays where it is", async () => {
    await reduceMotion();
    await renderInRouter(
      <>
        <ToastRegion />
        <Sheet isOpen onOpenChange={() => {}} title="Edit" placement="center">
          <p>Its content</p>
        </Sheet>
      </>,
      { width: 420, height: 900 },
    );
    const panel = getByCss('[data-sheet="panel"]');
    await expect.element(panel).toBeVisible();
    const before = rect(panel.element());
    still("A", "B", "C");
    await expect.poll(() => all().length).toBe(3);
    const after = rect(panel.element());
    expect([after.top, after.left, after.width, after.height].map(Math.round)).toEqual(
      [before.top, before.left, before.width, before.height].map(Math.round),
    );
  });
});

describe("the page's end room", () => {
  const room = () => parseFloat(document.documentElement.style.getPropertyValue("--toast-height"));
  const content = (el: HTMLElement) => {
    const style = getComputedStyle(el);
    return rect(el).height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  };

  test("equals the stack's height without its padding, follows a toast that grows, and writes an unchanged height once", async () => {
    const write = vi.spyOn(document.documentElement.style, "setProperty");
    await renderInRouter(<ToastRegion />);
    still("First", "Second");
    await expect.poll(() => all().length).toBe(2);
    const stack = await found(region);
    await expect.poll(() => room()).toBeCloseTo(content(stack), 1);
    const before = room();

    toast({ message: "Third, with a longer message than the others. ".repeat(6), timeout: null });
    await expect.poll(() => all().length).toBe(3);
    await expect.poll(() => room()).toBeGreaterThan(before);
    await expect.poll(() => room()).toBeCloseTo(content(stack), 1);

    // Every write is a new value: an unchanged height is never written again.
    const values = write.mock.calls.filter(([name]) => name === "--toast-height").map(([, value]) => value);
    expect(new Set(values).size).toBe(values.length);
    write.mockRestore();
  });
});

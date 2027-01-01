import { useState } from "react";
import { flushSync } from "react-dom";
import { describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInRouter } from "../test/render";
import { found } from "../test/found";
import { getByCss } from "../test/locators";
import { ConfirmDialog, Sheet } from "./index";
import { TypedConfirmDialog } from "./typed";

// TypedConfirmDialog, `busy` and the wait for a menu; the rest of the dialog is in primitives.browser.test.tsx.

const WORD = "Okafor Family";

function Harness({
  onConfirm,
  onSubmit,
  blocked = false,
  plain = false,
}: {
  onConfirm: (text: string) => void;
  onSubmit?: () => void;
  blocked?: boolean;
  plain?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const dialog = {
    open,
    title: "Delete it?",
    confirmLabel: "Delete",
    confirmDisabled: blocked,
    onClose: () => setOpen(false),
    children: <p data-child="">What goes</p>,
  };
  const confirmed = (text: string) => {
    onConfirm(text);
    setOpen(false);
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit?.();
      }}
    >
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      {plain ? (
        <ConfirmDialog {...dialog} onConfirm={() => confirmed("")} />
      ) : (
        <TypedConfirmDialog
          {...dialog}
          typed={{ label: "Type it", matches: (text) => text === WORD, inputMode: "email", name: "word" }}
          onConfirm={confirmed}
        />
      )}
      {/* A form's own submit, so Enter in the field would reach it. */}
      <button type="submit">Save</button>
    </form>
  );
}

const dialog = () => page.getByRole("dialog", { name: "Delete it?" });
const native = () => document.querySelector<HTMLDialogElement>("dialog");
const field = () => dialog().getByRole("textbox", { name: "Type it" });
const confirm = () => dialog().getByRole("button", { name: "Delete", exact: true });

const openIt = async () => {
  await userEvent.click(page.getByRole("button", { name: "Open" }));
  await expect.poll(() => native()?.open).toBe(true);
};
const closed = () => expect.poll(() => native()?.open).toBe(false);

describe("ConfirmDialog's typed confirm", () => {
  test("the field follows the children with its name and keyboard; the button waits for the text and gives it; Enter confirms only a match and never submits the form around it", async () => {
    const onConfirm = vi.fn();
    const onSubmit = vi.fn();
    await renderInRouter(<Harness onConfirm={onConfirm} onSubmit={onSubmit} />);
    await openIt();
    await expect.element(field()).toHaveAttribute("name", "word");
    await expect.element(field()).toHaveAttribute("inputmode", "email");
    const child = getByCss("[data-child]").element();
    expect(child.compareDocumentPosition(field().element()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await expect.element(confirm()).toBeDisabled();
    await userEvent.fill(field(), "Okafor");
    await expect.element(confirm()).toBeDisabled();
    await userEvent.keyboard("{Enter}");
    expect(onConfirm).not.toHaveBeenCalled();
    expect(native()?.open).toBe(true);

    await userEvent.fill(field(), WORD);
    await expect.element(confirm()).toBeEnabled();
    await userEvent.click(confirm());
    expect(onConfirm.mock.calls).toEqual([[WORD]]);
    await closed();

    await openIt();
    await userEvent.fill(field(), WORD);
    // A held key's repeat, or the Enter that ends a composition, isn't a press of its own.
    for (const init of [{ repeat: true }, { isComposing: true }])
      field()
        .element()
        .dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...init }),
        );
    expect(onConfirm).toHaveBeenCalledOnce();
    await userEvent.keyboard("{Enter}");
    expect(onConfirm.mock.calls).toEqual([[WORD], [WORD]]);
    await closed();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  test("confirmDisabled holds back the button and Enter, whatever is typed", async () => {
    const onConfirm = vi.fn();
    await renderInRouter(<Harness onConfirm={onConfirm} blocked />);
    await openIt();
    await userEvent.fill(field(), WORD);
    await expect.element(confirm()).toBeDisabled();
    await userEvent.keyboard("{Enter}");
    expect(onConfirm).not.toHaveBeenCalled();
    expect(native()?.open).toBe(true);
  });

  test("the text clears when Cancel, Escape or confirm closes it", async () => {
    await renderInRouter(<Harness onConfirm={() => undefined} />);
    for (const how of ["Cancel", "Escape", "confirm"]) {
      await openIt();
      await userEvent.fill(field(), WORD);
      if (how === "Escape") await userEvent.keyboard("{Escape}");
      else if (how === "confirm") await userEvent.click(confirm());
      else await userEvent.click(dialog().getByRole("button", { name: "Cancel" }));
      await closed();

      await openIt();
      await expect.element(field()).toHaveValue("");
      await expect.element(confirm()).toBeDisabled();
      await userEvent.keyboard("{Escape}");
      await closed();
    }
  });

  test("without typed there's no field and the button works at once", async () => {
    const onConfirm = vi.fn();
    await renderInRouter(<Harness onConfirm={onConfirm} plain />);
    await openIt();
    expect(native()?.querySelector("input")).toBeNull();
    await userEvent.click(confirm());
    expect(onConfirm).toHaveBeenCalledOnce();
    await closed();
  });
});

test("a question's mask is a sheet's: the same tint, from the app's own primary, and the same blur", async () => {
  document.documentElement.style.setProperty("--color-primary", "oklch(50% 0.2 145)");
  try {
    await renderInRouter(
      <>
        <Harness onConfirm={() => undefined} plain />
        <Sheet isOpen title="Behind it" onOpenChange={() => undefined}>
          <p>Fictional</p>
        </Sheet>
      </>,
    );
    const mask = (el: Element) => {
      const { backgroundColor, backdropFilter } = getComputedStyle(el);
      return { backgroundColor, backdropFilter };
    };
    const sheet = await found(() => document.querySelector('[data-sheet="overlay"]'));
    native()?.showModal();
    expect(mask(sheet).backdropFilter).toMatch(/blur\(/);
    await expect.poll(() => mask(native() ?? document.body)).toEqual(mask(sheet));
  } finally {
    document.documentElement.style.removeProperty("--color-primary");
  }
});

describe("ConfirmDialog's busy", () => {
  function Busy({
    onClose,
    onKeyDown,
    typed,
  }: {
    onClose: () => void;
    onKeyDown?: () => void;
    typed: boolean;
  }) {
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const dialog = {
      open,
      title: "Delete it?",
      confirmLabel: "Delete",
      busy,
      onClose: () => {
        onClose();
        setOpen(false);
      },
      onConfirm: () => undefined,
    };
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Open
        </button>
        <button type="button" hidden data-busy onClick={() => setBusy((was) => !was)} />
        <button type="button" hidden data-close onClick={() => setOpen(false)} />
        {/* What's around the dialog, as a sheet is. */}
        {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- listens in on what bubbles */}
        <div onKeyDown={(e) => e.key === "Escape" && onKeyDown?.()}>
          {typed ? (
            <TypedConfirmDialog {...dialog} typed={{ label: "Type it", matches: (text) => text === WORD }} />
          ) : (
            <ConfirmDialog {...dialog}>
              <label>
                Type it <input />
              </label>
            </ConfirmDialog>
          )}
        </div>
      </>
    );
  }

  const cancel = () => dialog().getByRole("button", { name: "Cancel" });
  /** Presses one of the harness's hidden buttons, outside the (modal) dialog. */
  const press = (what: "busy" | "close") => document.querySelector<HTMLElement>(`[data-${what}]`)?.click();
  const KINDS = [
    { kind: "plain", typed: false },
    { kind: "typed", typed: true },
  ];

  describe.each(KINDS)("$kind", ({ typed }) => {
    test("Escape twice and Cancel leave it open; once not busy, Escape closes it", async () => {
      const onClose = vi.fn();
      const onKeyDown = vi.fn();
      await renderInRouter(<Busy typed={typed} onClose={onClose} onKeyDown={onKeyDown} />);
      await openIt();
      await userEvent.fill(field(), WORD);
      press("busy");
      await expect.element(cancel()).toBeDisabled();

      const closes = vi.fn();
      native()?.addEventListener("close", closes);
      // From the field, then from the page (as once the pressed button is disabled).
      for (const focused of [true, false]) {
        if (!focused && document.activeElement instanceof HTMLElement) document.activeElement.blur();
        await userEvent.keyboard("{Escape}");
        await userEvent.keyboard("{Escape}");
      }
      expect(closes).not.toHaveBeenCalled();
      expect(native()?.matches(":modal")).toBe(true);
      await expect.element(field()).toHaveValue(WORD);
      expect(onClose).not.toHaveBeenCalled();
      expect(onKeyDown).not.toHaveBeenCalled();

      press("busy");
      await expect.element(cancel()).toBeEnabled();
      await userEvent.keyboard("{Escape}");
      await closed();
      // `open` turns false at once; the close event, and so onClose, can come a frame later.
      await expect.poll(() => onClose.mock.calls.length).toBe(1);
    });

    test("if it closes anyway, it shows again, with what was typed; its owner closes it while busy, and it stays closed", async () => {
      const onClose = vi.fn();
      await renderInRouter(<Busy typed={typed} onClose={onClose} />);
      await openIt();
      await userEvent.fill(field(), WORD);
      press("busy");
      await expect.element(cancel()).toBeDisabled();
      const closes = vi.fn();
      native()?.addEventListener("close", closes);
      for (const times of [1, 2]) {
        native()?.close();
        await expect.poll(() => closes.mock.calls.length).toBe(times);
        await expect.poll(() => native()?.matches(":modal")).toBe(true);
      }
      await expect.element(field()).toHaveValue(WORD);
      expect(onClose).not.toHaveBeenCalled();

      press("close");
      await expect.poll(() => closes.mock.calls.length).toBe(3);
      await closed();
    });
  });
});

describe("ConfirmDialog opened from a menu", () => {
  test("on a fast display it still waits for the menu to close: the wait is by the clock, not a count of frames", async () => {
    // Frames as fast as they can come, as on a display far past 60 Hz. By messages, not timers: the browser
    // holds a chain of timers to 4 ms each, and 60 of those can outlast the dialog's wait.
    let frames = 0;
    let menuGone: (() => void) | undefined;
    const due = new Map<number, FrameRequestCallback>();
    let lastId = 0;
    const channel = new MessageChannel();
    channel.port1.onmessage = ({ data: id }: MessageEvent<number>) => {
      const run = due.get(id);
      due.delete(id);
      run?.(performance.now());
    };
    const raf = vi.spyOn(window, "requestAnimationFrame").mockImplementation((run) => {
      // The menu leaves after 60 frames, past the 30 a count would wait.
      if (++frames === 60) menuGone?.();
      due.set(++lastId, run);
      channel.port2.postMessage(lastId);
      return lastId;
    });
    const caf = vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => void due.delete(id));
    // Only the frames since the press count.
    const pressed = () => {
      frames = 0;
      menuGone = () => menu.remove();
    };
    document.addEventListener("click", pressed, { capture: true, once: true });
    const menu = document.body.appendChild(document.createElement("div"));
    menu.setAttribute("role", "menu");
    let openedOverMenu: boolean | null = null;
    const watch = new MutationObserver(() => {
      if (native()?.open && openedOverMenu === null)
        openedOverMenu = !!document.querySelector('[role="menu"]');
    });
    try {
      await renderInRouter(<Harness onConfirm={() => undefined} plain />);
      watch.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open"] });
      await openIt();
      expect(openedOverMenu).toBe(false);
    } finally {
      watch.disconnect();
      menu.remove();
      document.removeEventListener("click", pressed, { capture: true });
      raf.mockRestore();
      caf.mockRestore();
      channel.port1.close();
    }
  });
});

describe("ConfirmDialog asked again at once", () => {
  test("the close event of the close before, arriving once it's open again, closes nothing", async () => {
    // Keep editing, then Back at once: the sheet guard's question goes and comes back before the event.
    const onClose = vi.fn();
    function Again() {
      const [open, setOpen] = useState(true);
      return (
        <>
          <button type="button" hidden data-shut onClick={() => setOpen(false)} />
          <button type="button" hidden data-ask onClick={() => setOpen(true)} />
          <ConfirmDialog
            open={open}
            title="Delete it?"
            confirmLabel="Delete"
            onConfirm={() => {}}
            onClose={() => {
              onClose();
              setOpen(false);
            }}
          />
        </>
      );
    }
    const press = (what: string) =>
      flushSync(() => document.querySelector<HTMLElement>(`[data-${what}]`)?.click());
    await renderInRouter(<Again />);
    await expect.poll(() => native()?.open).toBe(true);
    press("shut");
    press("ask");
    await expect.poll(() => native()?.open).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
  });
});

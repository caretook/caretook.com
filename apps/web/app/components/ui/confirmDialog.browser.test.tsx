import { useState } from "react";
import { describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInRouter } from "../../../test/device";
import { getByCss } from "../../../test/locators";
import { ConfirmDialog } from "./index";
import { TypedConfirmDialog } from "./typed";

// TypedConfirmDialog, and `busy`; the rest of the dialog is in primitives.browser.test.tsx.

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
  test("the field follows the children with its name and keyboard; the button waits for the text and gives it", async () => {
    const onConfirm = vi.fn();
    await renderInRouter(<Harness onConfirm={onConfirm} />);
    await openIt();
    await expect.element(field()).toHaveAttribute("name", "word");
    await expect.element(field()).toHaveAttribute("inputmode", "email");
    const child = getByCss("[data-child]").element();
    expect(child.compareDocumentPosition(field().element()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await expect.element(confirm()).toBeDisabled();
    await userEvent.fill(field(), "Okafor");
    await expect.element(confirm()).toBeDisabled();
    await userEvent.fill(field(), WORD);
    await expect.element(confirm()).toBeEnabled();
    await userEvent.click(confirm());
    expect(onConfirm.mock.calls).toEqual([[WORD]]);
    await closed();
  });

  test("Enter confirms a text that matches, and neither confirms nor submits the form around it before", async () => {
    const onConfirm = vi.fn();
    const onSubmit = vi.fn();
    await renderInRouter(<Harness onConfirm={onConfirm} onSubmit={onSubmit} />);
    await openIt();
    await userEvent.fill(field(), "Okafor");
    await userEvent.keyboard("{Enter}");
    expect(onConfirm).not.toHaveBeenCalled();
    expect(native()?.open).toBe(true);

    await userEvent.fill(field(), WORD);
    // A held key's repeat, or the Enter that ends a composition, isn't a press of its own.
    for (const init of [{ repeat: true }, { isComposing: true }])
      field()
        .element()
        .dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...init }),
        );
    expect(onConfirm).not.toHaveBeenCalled();
    await userEvent.keyboard("{Enter}");
    expect(onConfirm.mock.calls).toEqual([[WORD]]);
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

  test.each(["Cancel", "Escape", "confirm"])("the text clears when %s closes it", async (how) => {
    await renderInRouter(<Harness onConfirm={() => undefined} />);
    await openIt();
    await userEvent.fill(field(), WORD);
    if (how === "Escape") await userEvent.keyboard("{Escape}");
    else if (how === "confirm") await userEvent.click(confirm());
    else await userEvent.click(dialog().getByRole("button", { name: "Cancel" }));
    await closed();

    await openIt();
    await expect.element(field()).toHaveValue("");
    await expect.element(confirm()).toBeDisabled();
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
    test.each(["Escape", "Cancel"])(
      "Escape twice and Cancel leave it open; once not busy, %s closes it",
      async (how) => {
        const onClose = vi.fn();
        const onKeyDown = vi.fn();
        await renderInRouter(<Busy typed={typed} onClose={onClose} onKeyDown={onKeyDown} />);
        await openIt();
        await userEvent.fill(field(), WORD);
        press("busy");
        await expect.element(cancel()).toBeDisabled();

        // From the field: the key itself is held back, so it never even closes.
        const closes = vi.fn();
        native()?.addEventListener("close", closes);
        await userEvent.keyboard("{Escape}");
        await userEvent.keyboard("{Escape}");
        expect(closes).not.toHaveBeenCalled();

        // With focus on the page (as once the pressed button is disabled): the browser may close it.
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        await userEvent.keyboard("{Escape}");
        await userEvent.keyboard("{Escape}");
        await expect.poll(() => native()?.matches(":modal")).toBe(true);
        native()?.close();
        await expect.poll(() => closes.mock.calls.length).toBeGreaterThan(0);
        await expect.poll(() => native()?.matches(":modal")).toBe(true);

        await expect.element(field()).toHaveValue(WORD);
        expect(onClose).not.toHaveBeenCalled();
        expect(onKeyDown).not.toHaveBeenCalled();

        press("busy");
        await expect.element(cancel()).toBeEnabled();
        if (how === "Escape") await userEvent.keyboard("{Escape}");
        else await userEvent.click(cancel());
        await closed();
        expect(onClose).toHaveBeenCalled();
      },
    );

    test("a browser's cancel (the back gesture) is refused", async () => {
      const onClose = vi.fn();
      await renderInRouter(<Busy typed={typed} onClose={onClose} />);
      await openIt();
      const asks = () => native()?.dispatchEvent(new Event("cancel", { cancelable: true }));
      expect(asks()).toBe(true);
      press("busy");
      await expect.element(cancel()).toBeDisabled();
      expect(asks()).toBe(false);
    });

    test("its owner closes it while busy, and it stays closed", async () => {
      await renderInRouter(<Busy typed={typed} onClose={() => undefined} />);
      await openIt();
      press("busy");
      await expect.element(cancel()).toBeDisabled();
      const closes = vi.fn();
      native()?.addEventListener("close", closes);
      press("close");
      await expect.poll(() => closes.mock.calls.length).toBe(1);
      await closed();
    });
  });
});

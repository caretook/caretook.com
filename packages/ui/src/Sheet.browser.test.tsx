import { useState } from "react";
import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInRouter } from "../test/render";
import { Button, KitProvider, Sheet, toast, ToastRegion } from "./index";

// The sheet's own words come from the app (`KitProvider`); alone it says the kit's English. A toast
// over it hands focus back to it.

const useFrench = () => ({ words: { close: "Fermer" } });

test("alone, the sheet's close button says the kit's English", async () => {
  await renderInRouter(
    <Sheet isOpen title="Alone" onOpenChange={() => {}}>
      <p>Plain</p>
    </Sheet>,
  );
  await expect
    .element(page.getByRole("dialog", { name: "Alone" }).getByRole("button", { name: "Close" }))
    .toBeVisible();
});

test("under KitProvider the close button takes the app's word", async () => {
  await renderInRouter(
    <KitProvider useSettings={useFrench}>
      <Sheet isOpen title="Translated" onOpenChange={() => {}}>
        <p>Plain</p>
      </Sheet>
    </KitProvider>,
  );
  const sheet = page.getByRole("dialog", { name: "Translated" });
  await expect.element(sheet.getByRole("button", { name: "Fermer" })).toBeVisible();
  await expect.element(sheet.getByRole("button", { name: "Close" })).not.toBeInTheDocument();
});

function WithToast() {
  const [field, setField] = useState(true);
  return (
    <>
      <ToastRegion />
      <Sheet isOpen title="Edit" onOpenChange={() => {}}>
        {field && <input aria-label="Name" />}
        <Button onClick={() => setField(false)}>Drop the field</Button>
      </Sheet>
    </>
  );
}

test("a toast over a sheet, closed from the keyboard with what had focus gone, hands focus back to the sheet", async () => {
  await renderInRouter(<WithToast />);
  const sheet = page.getByRole("dialog", { name: "Edit" });
  await expect.element(sheet).toBeVisible();
  (sheet.getByRole("textbox", { name: "Name" }).element() as HTMLElement).focus();
  toast({ message: "Saved", timeout: null });
  const dismiss = page.getByRole("alertdialog", { name: "Saved" }).getByRole("button", { name: "Dismiss" });
  await expect.element(dismiss).toBeVisible();
  (dismiss.element() as HTMLElement).focus();
  // What had focus before the toast leaves the page.
  (sheet.getByRole("button", { name: "Drop the field" }).element() as HTMLElement).click();
  await expect.element(sheet.getByRole("textbox", { name: "Name" })).not.toBeInTheDocument();
  (dismiss.element() as HTMLElement).focus();
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => document.querySelector("[data-toast]")).toBeNull();
  await expect
    .poll(() => document.querySelector('[data-sheet="panel"]')?.contains(document.activeElement))
    .toBe(true);
});

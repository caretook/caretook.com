import { expect, test } from "vitest";
import { page } from "vitest/browser";

import { renderInRouter } from "../test/render";
import { KitProvider, Sheet } from "./index";

// The sheet's own words come from the app (`KitProvider`); alone it says the kit's English.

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
    <KitProvider words={{ close: "Fermer" }}>
      <Sheet isOpen title="Translated" onOpenChange={() => {}}>
        <p>Plain</p>
      </Sheet>
    </KitProvider>,
  );
  const sheet = page.getByRole("dialog", { name: "Translated" });
  await expect.element(sheet.getByRole("button", { name: "Fermer" })).toBeVisible();
  await expect.element(sheet.getByRole("button", { name: "Close" })).not.toBeInTheDocument();
});

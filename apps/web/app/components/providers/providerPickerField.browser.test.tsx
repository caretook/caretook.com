import { StrictMode } from "react";
import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderInRouter } from "../../../test/device";
import { found } from "../../../test/found";
import { ProviderPickerField } from "./ProviderPickerField";

// The picker tells its form of a change the hidden inputs never say. Made-up names only.
test("a removal is said to the form as an input; mounting says nothing, though a dev build mounts twice", async () => {
  const heard = vi.fn();
  await renderInRouter(
    <StrictMode>
      <form onInput={heard}>
        <ProviderPickerField
          pickerId="pharmacy"
          name="pharmacyId"
          newName="pharmacyNew"
          legend="Pharmacy"
          chipsLabel="Pharmacy"
          noun="pharmacy"
          placeholder="Search"
          emptyText="None"
          fits={() => true}
          providers={[]}
          initialId={null}
          initialNew="Maple Example Drug"
        />
      </form>
    </StrictMode>,
  );
  const remove = await found(() => document.querySelector<HTMLElement>("li[data-chip] button"));
  expect(heard).not.toHaveBeenCalled();
  await userEvent.click(page.elementLocator(remove));
  await expect.poll(() => heard.mock.calls.length).toBe(1);
});

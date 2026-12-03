import { useState } from "react";
import { describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";

import { renderInRouter } from "../../../test/device";
import { CheckField } from "./index";

describe("CheckField", () => {
  test("clicking its label toggles it; help and error are its description; an aria-label names it instead", async () => {
    function Example() {
      const [error, setError] = useState<string>();
      return (
        <>
          <CheckField label="1 hour before" name="lead" />
          <CheckField label="I know them" help="Only invite people you know." error={error} />
          <button type="button" onClick={() => setError("Confirm that you know them.")}>
            Fail
          </button>
          <CheckField label="Locked" aria-label="Lock Sam in easy mode" />
        </>
      );
    }
    const { screen } = await renderInRouter(<Example />);
    const lead = screen.getByRole("checkbox", { name: "1 hour before" });
    await expect.element(lead).not.toBeChecked();
    await userEvent.click(screen.getByText("1 hour before"));
    await expect.element(lead).toBeChecked();
    await userEvent.click(screen.getByText("1 hour before"));
    await expect.element(lead).not.toBeChecked();

    const box = screen.getByRole("checkbox", { name: "I know them" });
    await expect.element(box).toHaveAccessibleDescription("Only invite people you know.");
    await expect.element(box).not.toHaveAttribute("aria-invalid");
    await userEvent.click(screen.getByRole("button", { name: "Fail" }));
    await expect.element(box).toHaveAttribute("aria-invalid", "true");
    await expect
      .element(box)
      .toHaveAccessibleDescription("Only invite people you know. Confirm that you know them.");

    await expect.element(screen.getByRole("checkbox", { name: "Lock Sam in easy mode" })).toBeVisible();
    await expect.element(screen.getByText("Locked")).toBeVisible();
  });
});

import { useState } from "react";
import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";

import { renderInRouter } from "../test/render";
import { SliderField } from "./index";

function Steps() {
  const [value, setValue] = useState(1);
  return (
    <>
      <h2 id="often">How often</h2>
      <SliderField
        labelledBy="often"
        steps={3}
        value={value}
        onChange={setValue}
        says={["Never.", "Often.", "Always."][value]!}
        ends={["Never", "Always"]}
      />
    </>
  );
}

test("is a native range the arrow keys move, 44px to touch, that says its step in words", async () => {
  const { screen } = await renderInRouter(<Steps />);
  const slider = screen.getByRole("slider", { name: "How often" });
  await expect.element(slider).toHaveAttribute("aria-valuetext", "Often.");
  expect(slider.element().getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  (slider.element() as HTMLElement).focus();
  await userEvent.keyboard("{ArrowRight}{ArrowRight}");
  await expect.element(slider).toHaveAttribute("aria-valuetext", "Always.");
  await expect.element(screen.getByText("Always.", { exact: true })).toBeVisible();
});

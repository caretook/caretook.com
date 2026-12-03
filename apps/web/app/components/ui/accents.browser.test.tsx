import { Heart } from "lucide-react";
import { expect, test } from "vitest";
import { page } from "vitest/browser";

import { renderInRouter } from "../../../test/device";
import { IconChip } from "./index";

test("is decorative by default and named when given a label", async () => {
  await renderInRouter(
    <>
      <IconChip icon={Heart} accent="pink" />
      <IconChip icon={Heart} accent="pink" label="Symptom" />
    </>,
  );
  await expect.element(page.getByRole("img", { name: "Symptom" })).toBeVisible();
  expect(page.getByRole("img").all()).toHaveLength(1);
  expect(document.querySelector("[data-icon-chip]")?.getAttribute("aria-hidden")).toBe("true");
});

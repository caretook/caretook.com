import { expect, test } from "vitest";

import { renderInRouter } from "../test/render";
import { Field } from "./index";

test("help is the same size under a shown label and a hidden one", async () => {
  const { screen } = await renderInRouter(
    <>
      <Field label="Name" kind="input" help="As on the card.">
        {(control) => <input {...control} />}
      </Field>
      <Field label="Note" kind="textarea" labelHidden help="Only helpers see it.">
        {(control) => <textarea {...control} />}
      </Field>
    </>,
  );
  const size = (text: string) => getComputedStyle(screen.getByText(text).element()).fontSize;
  await expect.element(screen.getByText("Only helpers see it.")).toBeVisible();
  expect(size("Only helpers see it.")).toBe(size("As on the card."));
});

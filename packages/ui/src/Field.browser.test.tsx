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

test("every kind of control in error has the same red edge", async () => {
  await renderInRouter(
    <>
      <Field label="Name" kind="input" error="Say who.">
        {(control) => <input {...control} />}
      </Field>
      <Field label="Form" kind="select" error="Pick one.">
        {(control) => <select {...control} />}
      </Field>
      <Field label="Directions" kind="textarea" error="Say how.">
        {(control) => <textarea {...control} />}
      </Field>
      <textarea aria-label="Fine" className="textarea" />
    </>,
  );
  const edge = (selector: string) => getComputedStyle(document.querySelector(selector)!).borderTopColor;
  const red = edge("input");
  expect(red).not.toBe(edge("[aria-label=Fine]"));
  expect(edge("select")).toBe(red);
  expect(edge("textarea[aria-invalid]")).toBe(red);
});

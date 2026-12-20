import { page, userEvent } from "vitest/browser";
import { found } from "../../../../../test/found";

/** The care period form's kind dropdown (its trigger button). */
export const TYPE_TRIGGER = () =>
  document.querySelector<HTMLButtonElement>("[data-period-form] [data-period-type]");

/** The kind the form will post (its hidden input), "" before a pick. */
export const chosenType = () =>
  document.querySelector<HTMLInputElement>('[data-period-form] input[name="type"]')?.value;

/** Opens the kind dropdown and picks the option named `name`. */
export async function chooseType(name: string) {
  await userEvent.click(await found(TYPE_TRIGGER));
  await userEvent.click(page.getByRole("menuitemradio", { name, exact: true }));
}

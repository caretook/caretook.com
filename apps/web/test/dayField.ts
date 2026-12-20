import { common } from "@caretook/data/i18n";
import { userEvent } from "vitest/browser";
import { textOf } from "../app/lib/i18n/text";
import { found } from "./found";

/** Where to look for the field: a form, a dialog, or the page. */
type Within = () => ParentNode | null | undefined;

const parts = (name: string, within: Within) =>
  within()?.querySelector<HTMLElement>(`[data-day-field] [data-date-field="${name}"]`);

/** One part of the `DayField` posting `name`. */
export const dayPart = (name: string, type: "month" | "day" | "year", within: Within = () => document) =>
  parts(name, within)?.querySelector<HTMLElement>(`[data-type="${type}"]`);

/** What the `DayField` posts: "YYYY-MM-DD", "" for none, undefined while it isn't there. */
export const postedDay = (name: string, within: Within = () => document) =>
  parts(name, within)?.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.value;

/** Types a day ("YYYY-MM-DD") into the `DayField` posting `name`, part by part. */
export async function typeDay(name: string, day: string, within: Within = () => document) {
  const [year, month, date] = day.split("-").map(Number);
  for (const [type, value] of [
    ["month", month],
    ["day", date],
    ["year", year],
  ] as const) {
    (await found(() => dayPart(name, type, within))).focus();
    await userEvent.keyboard(String(value));
  }
}

/** Blanks one part, which leaves the day half typed. */
export async function blankPart(
  name: string,
  type: "month" | "day" | "year",
  within: Within = () => document,
) {
  const part = await found(() => dayPart(name, type, within));
  part.focus();
  // Each press takes a digit, the last one the part.
  for (let i = 0; i < 4 && part.dataset.placeholder === undefined; i++)
    await userEvent.keyboard("{Backspace}");
}

/** Presses the field's Clear button. */
export async function clearDay(name: string, within: Within = () => document) {
  await userEvent.click(
    await found(() =>
      parts(name, within)
        ?.closest("[data-day-field]")
        ?.querySelector<HTMLElement>(`button[aria-label="${textOf(common)("kit.clearDate")}"]`),
    ),
  );
}

/** The field's message, null for none. */
export const dayError = (name: string, within: Within = () => document) =>
  parts(name, within)
    ?.closest("[data-day-field]")
    ?.querySelector('[slot="errorMessage"]')
    ?.textContent?.trim() || null;

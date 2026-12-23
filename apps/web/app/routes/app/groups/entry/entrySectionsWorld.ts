import { entries } from "@caretook/data/i18n";
import { userEvent } from "vitest/browser";
import { found, waitUntil } from "../../../../../test/found";

// The entry page header's sections (Seeing, Going to, Caretakers, Roles)
// start closed but for one with a role needed and a Going to with a place: tests that reach into one open it
// first, by its heading, as a person would.

/** The toggle of the entry header's section `region` ("with", "place", "caretakers", "roles"). */
export const sectionToggle = (region: string) =>
  document.querySelector<HTMLButtonElement>(`main header [data-region="${region}"] [data-section-toggle]`);

/** Open the entry header's section `region` by its heading, unless it's open. */
export const openSection = async (region = "with") => {
  const toggle = await found(() => sectionToggle(region), { message: `the ${region} heading` });
  if (toggle.getAttribute("aria-expanded") !== "true") await userEvent.click(toggle);
  await waitUntil(() => sectionToggle(region)?.getAttribute("aria-expanded") === "true", `${region}, open`);
};

/** The entry page's ⋯ menu: its Manage people opens the People sheet, and focus comes back to it. */
export const ADD_LINK = () => document.querySelector<HTMLButtonElement>("main header [data-entry-actions]");
/** The entry page's ⋯ menu, once it's there. */
export const addLink = () => found(ADD_LINK, { message: "the entry's ⋯ menu" });
const ITEM = (label: string) =>
  [...document.querySelectorAll<HTMLElement>("[role=menuitem]")].find(
    (item) => item.textContent.trim() === label,
  ) ?? null;
const ADD_PEOPLE = (label: string = entries.text.menu.manageCaretakers) => ITEM(label);
/** Opens the People sheet: the page's ⋯, then its Manage people (`label`, in another language). */
export const openPeople = async (label?: string) => {
  await userEvent.click(await addLink());
  await userEvent.click(await found(() => ADD_PEOPLE(label), { message: "Manage people" }));
};
/** Opens the providers sheet: the page's ⋯, then its Manage contacts. */
export const openProviders = async () => {
  await userEvent.click(await addLink());
  await userEvent.click(
    await found(() => ITEM(entries.text.menu.manageProviders), { message: "Manage contacts" }),
  );
};
/** Whether the page's ⋯ offers Manage people (no ⋯ offers nothing); the menu is closed again. */
export const offersManageCaretakers = async () => {
  const menu = ADD_LINK();
  if (!menu) return false;
  await userEvent.click(menu);
  await waitUntil(() => !!document.querySelector("[role=menu]"), "the ⋯ menu");
  const offered = !!ADD_PEOPLE();
  await userEvent.keyboard("{Escape}");
  await waitUntil(() => !document.querySelector("[role=menu]"), "the ⋯ menu, closed");
  return offered;
};

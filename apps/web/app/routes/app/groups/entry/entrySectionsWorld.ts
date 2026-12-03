import { userEvent } from "vitest/browser";
import { found, waitUntil } from "../../../../../test/found";

// The entry page header's sections (Providers, Caretakers, Roles) start
// closed but for one with a role needed: tests that reach into one open it
// first, by its heading, as a person would.

/** The toggle of the entry header's section `region` ("with", "caretakers", "roles"). */
export const sectionToggle = (region: string) =>
  document.querySelector<HTMLButtonElement>(`main header [data-region="${region}"] [data-section-toggle]`);

/** Open the entry header's section `region` by its heading, unless it's open. */
export const openSection = async (region = "with") => {
  const toggle = await found(() => sectionToggle(region), { message: `the ${region} heading` });
  if (toggle.getAttribute("aria-expanded") !== "true") await userEvent.click(toggle);
  await waitUntil(() => sectionToggle(region)?.getAttribute("aria-expanded") === "true", `${region}, open`);
};

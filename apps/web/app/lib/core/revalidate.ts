import type { ShouldRevalidateFunctionArgs } from "react-router";

/**
 * A sheet that leaves on a save needn't load again after a submission: the
 * local write shows through its live queries. Anything else revalidates as usual.
 */
export function shouldRevalidate({
  formMethod,
  defaultShouldRevalidate,
}: Pick<ShouldRevalidateFunctionArgs, "formMethod" | "defaultShouldRevalidate">) {
  if (formMethod) return false;
  return defaultShouldRevalidate;
}

let shown = false;

/** The /app frame has rendered (its layout says so): the page's first load is over. */
export const markAppShown = () => {
  shown = true;
};

/**
 * Whether the page is still on its first load. A sheet's address opened as a page can redirect to
 * its list then (someone who can't write, a record that's gone). The service worker's page knows
 * none of the list's data, but the router takes it as loaded, with null: so a rule that skips the
 * list's loader when only its sheet changed must load it while this is true.
 */
export const isFirstLoad = () => !shown;

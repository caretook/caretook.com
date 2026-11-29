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

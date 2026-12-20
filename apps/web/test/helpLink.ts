import { userEvent } from "vitest/browser";
import { found } from "./found";

/** Presses a screen's link to its help page, without a tab opening in the test; returns the link. */
export async function pressHelpLink(page: string) {
  const link = await found(() => document.querySelector<HTMLAnchorElement>(`a[data-help-page="${page}"]`));
  // After the link's own handler.
  const stay = (event: MouseEvent) => event.preventDefault();
  window.addEventListener("click", stay);
  try {
    await userEvent.click(link);
  } finally {
    window.removeEventListener("click", stay);
  }
  return link;
}

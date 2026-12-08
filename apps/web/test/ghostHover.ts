import { expect } from "vitest";
import { userEvent } from "vitest/browser";
import { buttonClass } from "~/components/ui/buttonClass";

const bg = (el: Element) => getComputedStyle(el).backgroundColor;

/** The kit's ghost button's hovered background, read off one hovered on the page. */
async function kitGhostHover() {
  const ghost = document.createElement("button");
  ghost.type = "button";
  ghost.className = buttonClass({ variant: "ghost" });
  ghost.textContent = "Kit ghost";
  // Read as it ends up, not mid-fade.
  ghost.style.transition = "none";
  document.body.append(ghost);
  try {
    await userEvent.hover(ghost);
    return bg(ghost);
  } finally {
    await userEvent.unhover(ghost);
    ghost.remove();
  }
}

/**
 * Hovers `el` and expects the kit ghost button's hover fill as its background:
 * one that shows on the page (`body`'s `base-200`).
 */
export async function expectGhostHover(el: HTMLElement) {
  const kit = await kitGhostHover();
  expect(kit).not.toBe(bg(document.body));
  await userEvent.hover(el);
  await expect.poll(() => bg(el)).toBe(kit);
  expect(bg(el)).not.toBe(bg(document.body));
  await userEvent.unhover(el);
}

import { locators, page } from "vitest/browser";
import type { Locator } from "vitest/browser";

// A CSS selector as a Vitest locator, for the kit's own tests (test/setup.ts imports this).

locators.extend({
  getByCss(selector: string) {
    return `css=${selector}`;
  },
});

declare module "vitest/browser" {
  interface LocatorSelectors {
    /** A retrying locator for a CSS selector. */
    getByCss(selector: string): Locator;
  }
}

/** A retrying locator for a CSS selector, in the whole page or `within` a locator or element. */
export function getByCss(selector: string, { within }: { within?: Locator | Element } = {}): Locator {
  if (within === undefined) return page.getByCss(selector);
  const scope = within instanceof Element ? page.elementLocator(within) : within;
  return scope.getByCss(selector);
}

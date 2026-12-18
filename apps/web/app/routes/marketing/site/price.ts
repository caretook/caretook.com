/**
 * The price promise, in one place so the pages can't drift: the headline is
 * the price band's heading, and each language has one short line and three promises.
 * `PRICE_LINE` is the short one: closing home's hero lead and in the features
 * page's closing band. `HOME_PRICE_PROMISE` is the home price band's body,
 * `ABOUT_PRICE_PROMISE` the end of About's beliefs, `PRICE_PROMISE` the FAQ's
 * cost answer. The English ones are the user's words (2026-12-17): what's free
 * today stays free, for every family, and only something new that costs more to
 * run may ever be paid (About leaves that last part out). The Spanish (`…_ES`) say the same.
 *
 * Everywhere else "free" is tied to the essentials, never to every feature:
 * don't write "free forever" unqualified, and don't promise future features
 * free (docs/domain/marketing.md, _Claims rule_).
 * The terms (`terms/content.ts`, `early-access`) make the same promise in their
 * own words, as a promise about price (card a1711): change them together.
 */
export const PRICE_HEADLINE = "Free for families";

export const PRICE_LINE = "Free for families, and it stays free.";

export const HOME_PRICE_PROMISE =
  "What's free today stays free. We'd only ever charge for something new that costs more to run.";

export const ABOUT_PRICE_PROMISE = "What's free today stays free.";

export const PRICE_PROMISE =
  "Nothing. Caretook is free for families, and what's free today stays free. We'd only ever charge for something new that costs more to run.";

/** The headline, the line and the promises in Spanish (`/es/` pages); a draft, reviewed: false. */
export const PRICE_HEADLINE_ES = "Gratis para las familias";

export const PRICE_LINE_ES = "Gratis para las familias, y seguirá siendo gratis.";

export const HOME_PRICE_PROMISE_ES =
  "Lo que hoy es gratis seguirá siendo gratis. Solo cobraríamos por algo nuevo que cueste más mantener.";

export const ABOUT_PRICE_PROMISE_ES = "Lo que hoy es gratis seguirá siendo gratis.";

export const PRICE_PROMISE_ES =
  "Nada. Caretook es gratis para las familias, y lo que hoy es gratis seguirá siéndolo. Solo cobraríamos por algo nuevo que cueste más mantener.";

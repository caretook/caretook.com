/**
 * The price promise, in one place so the pages can't drift: the headline is
 * the price band's heading. Two English
 * promises, both the user's words (2026-12-11) and both promising future
 * features to families who join now: `HOME_PRICE_PROMISE` is the home price
 * band's body, `PRICE_PROMISE` the FAQ's cost answer. The Spanish sentence,
 * shared by both `/es/` pages, still promises the essentials until B-1953.
 *
 * Everywhere else "free" is tied to the essentials, never to every feature:
 * don't write "free forever" unqualified, and don't promise future features
 * free (docs/domain/marketing.md, _Claims rule_). The two English promises do
 * promise them: those sentences are the user's exception, so keep them as written.
 * The terms (`terms/content.ts`, `early-access`) make the same promise in their
 * own words, as a promise about price (card a1711): change them together.
 */
export const PRICE_HEADLINE = "Free for families";

export const HOME_PRICE_PROMISE =
  "It stays free. Whatever we add later, families who join now keep everything they have.";

export const PRICE_PROMISE =
  "Nothing. Caretook is free for families and stays free. Whatever we add later, families who join now keep everything they have.";

/** The same two sentences in Spanish (`/es/` pages); a draft, reviewed: false. */
export const PRICE_HEADLINE_ES = "Gratis para las familias";

export const PRICE_PROMISE_ES =
  "Lo esencial (la cronología, las notas, los medicamentos y compartir con la familia) es gratis, siempre. Si algún día agregamos extras de pago, las primeras familias conservan lo que tienen, gratis.";

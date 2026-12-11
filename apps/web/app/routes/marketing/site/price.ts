/**
 * The price promise, in one place so the pages can't drift: the headline is
 * the hero and features eyebrows and the price band's heading. Two English
 * promises: `HOME_PRICE_PROMISE` is the home price band's body (its wording is
 * the user's, 2026-12-11), `PRICE_PROMISE` the FAQ's cost answer. The Spanish
 * sentence is shared by both `/es/` pages.
 *
 * Everywhere else "free" is tied to the essentials, never to every feature:
 * don't write "free forever" unqualified, and don't promise future features
 * free (docs/domain/marketing.md, _Claims rule_). `HOME_PRICE_PROMISE` does
 * promise them: that one sentence is the user's exception, so keep it as written.
 */
export const PRICE_HEADLINE = "Free for families";

export const HOME_PRICE_PROMISE =
  "It stays free. Whatever we add later, families who join now keep everything they have.";

export const PRICE_PROMISE =
  "The essentials (timeline, notes, medications, sharing with family) are free, always. If we ever add paid extras, early families keep what they have, free.";

/** The same two sentences in Spanish (`/es/` pages); a draft, reviewed: false. */
export const PRICE_HEADLINE_ES = "Gratis para las familias";

export const PRICE_PROMISE_ES =
  "Lo esencial (la cronología, las notas, los medicamentos y compartir con la familia) es gratis, siempre. Si algún día agregamos extras de pago, las primeras familias conservan lo que tienen, gratis.";

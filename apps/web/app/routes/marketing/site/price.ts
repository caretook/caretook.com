/**
 * The price promise, in one place so the pages can't drift: the headline is
 * the price band's heading. Two English
 * promises, both the user's words (2026-12-11) and both promising future
 * features to families who join now: `HOME_PRICE_PROMISE` is the home price
 * band's body, `PRICE_PROMISE` the FAQ's cost answer. Each language has both
 * sentences: the Spanish ones follow the English, sentence by sentence.
 *
 * Everywhere else "free" is tied to the essentials, never to every feature:
 * don't write "free forever" unqualified, and don't promise future features
 * free (docs/domain/marketing.md, _Claims rule_). The two English promises do
 * promise them: those sentences are the user's exception, so keep them as written.
 */
export const PRICE_HEADLINE = "Free for families";

export const HOME_PRICE_PROMISE =
  "It stays free. Whatever we add later, families who join now keep everything they have.";

export const PRICE_PROMISE =
  "Nothing. Caretook is free for families and stays free. Whatever we add later, families who join now keep everything they have.";

/** The Spanish headline and both sentences (`/es/` pages); a draft, reviewed: false. */
export const PRICE_HEADLINE_ES = "Gratis para las familias";

export const HOME_PRICE_PROMISE_ES =
  "Seguirá siendo gratis. Agreguemos lo que agreguemos más adelante, las familias que se unen ahora conservan todo lo que tienen.";

export const PRICE_PROMISE_ES =
  "Nada. Caretook es gratis para las familias y seguirá siéndolo. Agreguemos lo que agreguemos más adelante, las familias que se unen ahora conservan todo lo que tienen.";

/**
 * The price promise, in one place so the pages can't drift: the headline is
 * the price band's heading, and each language has two promises.
 * `HOME_PRICE_PROMISE` is the home price band's body, `PRICE_PROMISE` the FAQ's
 * cost answer. The English ones are the user's words (2026-12-11), and both
 * promise future features to families who join now; the Spanish (`…_ES`) say
 * the same.
 *
 * Everywhere else "free" is tied to the essentials, never to every feature:
 * don't write "free forever" unqualified, and don't promise future features
 * free (docs/domain/marketing.md, _Claims rule_). These promises do promise
 * them: those sentences are the user's exception, so keep them as written.
 * The terms (`terms/content.ts`, `early-access`) make the same promise in their
 * own words, as a promise about price (card a1711): change them together.
 */
export const PRICE_HEADLINE = "Free for families";

export const HOME_PRICE_PROMISE =
  "It stays free. Whatever we add later, families who join now keep everything they have.";

export const PRICE_PROMISE =
  "Nothing. Caretook is free for families and stays free. Whatever we add later, families who join now keep everything they have.";

/** The headline and both promises in Spanish (`/es/` pages); a draft, reviewed: false. */
export const PRICE_HEADLINE_ES = "Gratis para las familias";

export const HOME_PRICE_PROMISE_ES =
  "Seguirá siendo gratis. Agreguemos lo que agreguemos más adelante, las familias que se unen ahora conservan todo lo que tienen.";

export const PRICE_PROMISE_ES =
  "Nada. Caretook es gratis para las familias y seguirá siéndolo. Agreguemos lo que agreguemos más adelante, las familias que se unen ahora conservan todo lo que tienen.";

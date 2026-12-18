import type { PageMeta } from "../sections/types";

import { ABOUT_PRICE_PROMISE } from "../site/price";

/**
 * The support page's copy: fundraising, told as a story: the opening makes
 * the ask, then come a note from the founders, what a gift does, and the ask again.
 * A gift is support for a company, never a charge or a charity: `give.terms` says so, once, small.
 * `give` and the buttons show only when the site has a support link; the rest always does.
 */
export const content = {
  meta: {
    title: "Support Caretook",
    description:
      "Help cover what Caretook costs to run with a one-time gift through Stripe. It is not tax-deductible, and it doesn't unlock anything.",
  },
  hero: {
    eyebrow: "Support Caretook",
    heading: "Caretook is free for families. Help us keep it that way.",
    lead: "Caregiving already costs a family enough. We didn't want Caretook to be one more bill, so there isn't one.",
    note: ABOUT_PRICE_PROMISE,
  },
  letter: {
    id: "a-note-from-us",
    heading: "A note from the two of us",
    paragraphs: [
      "We built Caretook after caring for our own fathers, and we know what that takes out of a family. So it's free.",
      "Most free apps pay their way with ads or by selling what they know about you. We won't do either with a family's health information.",
      "But a free app still has bills, and every family's journal lives on servers we pay for each month. So we're asking instead.",
    ],
    closing: "If Caretook has helped your family, a gift helps us keep it free for the next one.",
    signature: "Bo and Tedder",
    more: "Read our story",
  },
  does: {
    id: "what-a-gift-does",
    heading: "What your gift does",
    items: [
      {
        heading: "Keeps the lights on",
        body: "It pays for the database that holds each family's journal and the sync that keeps everyone's phone up to date.",
      },
      {
        heading: "Keeps it free",
        body: "Families who can spare something carry Caretook for the ones who can't.",
      },
      {
        heading: "Keeps it private",
        body: "No ads, and no selling anyone's data. Gifts are how we'd rather pay the bills.",
      },
    ],
  },
  give: {
    id: "give",
    heading: "Chip in, once",
    body: "Give any amount that feels right to you. There's nothing to sign up for and nothing to cancel.",
    button: "Give through Stripe",
    note: "Stripe's page takes your card and emails your receipt. We never see your card.",
    terms:
      "Caretook is a company, not a charity: a gift is not tax-deductible, and it doesn't unlock anything.",
  },
} satisfies {
  meta: PageMeta;
  hero: { eyebrow: string; heading: string; lead: string; note: string };
  letter: {
    id: string;
    heading: string;
    paragraphs: string[];
    closing: string;
    signature: string;
    more: string;
  };
  does: { id: string; heading: string; items: [Fact, Fact, Fact] };
  give: { id: string; heading: string; body: string; button: string; note: string; terms: string };
};

type Fact = { heading: string; body: string };

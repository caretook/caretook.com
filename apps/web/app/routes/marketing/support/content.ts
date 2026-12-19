import type { PageMeta } from "../sections/types";

import { ABOUT_PRICE_PROMISE } from "../site/price";

/**
 * The support page's copy: fundraising, told as a story: the opening makes
 * the ask, then come a note from the founders, what a gift does, and the ask again.
 * The founders pay for Caretook: a gift helps them let more families in, and never funds it (docs/domain/marketing.md).
 * A gift is support for a company, never a charge or a charity: `give.terms` says so, once, small.
 * `give` and the buttons show only when the site has a support link; the rest always does.
 */
export const content = {
  meta: {
    title: "Support Caretook",
    description:
      "Caretook is free for families. We pay for it ourselves, and a one-time gift helps us let more families in.",
  },
  hero: {
    heading: "Caretook is free for families. Help us open it to more of them.",
    lead: "Caregiving already costs a family enough. We didn't want Caretook to be one more bill, so there isn't one.",
    note: ABOUT_PRICE_PROMISE,
  },
  letter: {
    id: "a-note-from-us",
    heading: "A note from the two of us",
    paragraphs: [
      "We built Caretook after caring for our own fathers, and we know what that takes out of a family. So it's free.",
      "Most free apps pay their way with ads or by selling what they know about you. We won't do either with a family's health information.",
      "A free app still has bills, and right now the two of us pay them. Every family we let in adds to them. So if you can spare something, it helps us say yes to more families.",
    ],
    closing: "If Caretook has helped your family, a gift helps us make room for the next one.",
    signature: "Bo and Tedder",
    more: "Read our story",
  },
  does: {
    id: "what-a-gift-does",
    heading: "What your gift does",
    items: [
      {
        heading: "Helps keep the lights on",
        body: "It pays for the database that holds each family's journal and the sync that keeps everyone's phone up to date.",
      },
      {
        heading: "Helps more families in",
        body: "We let families in only as fast as we can afford to support them. A gift lets us say yes sooner.",
      },
      {
        heading: "Helps keep it private",
        body: "No ads, and no selling anyone's data. A gift is help we can take without either.",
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
  hero: { heading: string; lead: string; note: string };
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

import type { PageMeta } from "../sections/types";

import { PRICE_PROMISE } from "../site/price";

/** The support page's copy: a gift is support for a company, never a charge or a charity. */
export const content = {
  meta: {
    title: "Support Caretook",
    description:
      "Help cover what Caretook costs to run with a one-time gift through Stripe. It is not tax-deductible, and it doesn't unlock anything.",
  },
  heading: "Support Caretook",
  price: PRICE_PROMISE,
  help: "If Caretook helps your family and you'd like to help cover what it costs to run, you can give any amount, once.",
  terms:
    "Caretook is a company, not a charity: a gift is not tax-deductible, and it doesn't unlock anything.",
  button: "Give through Stripe",
  note: "Stripe's page takes your card and emails your receipt. We never see your card.",
} satisfies {
  meta: PageMeta;
  heading: string;
  price: string;
  help: string;
  terms: string;
  button: string;
  note: string;
};

import { BRAND } from "../../../components/brand/name";

import { layoutContent } from "../layout/content";
import type { HeroContent, PageMeta, TourContent, WaitlistDialogContent } from "../sections/types";
import { easyEntry, easyEntryViews, easyEntryWays } from "../site/easyEntry";
import { MARKETING_LINKS } from "../site/pages";
import { HOME_PRICE_PROMISE, PRICE_HEADLINE, PRICE_LINE } from "../site/price";

/**
 * Home page copy (draft: the user edits it). Change the words here; the
 * layout is in the section components and `route.tsx`.
 */
export const homeContent = {
  meta: {
    title: `${BRAND.name}: ${BRAND.tagline} A family caregiver journal`,
    description:
      "Care, taken. A free, shared journal for a loved one's care: daily notes, symptoms, vitals, medications and appointments. On any phone, even offline.",
    // A shared link's card: the share image already shows the name, tagline and
    // descriptor, so these say something else.
    share: {
      title: "Write it down once. Everyone helping can see it.",
      description:
        "A free, shared place for a loved one's daily notes, symptoms, vitals, medications and appointments. On any phone, even offline.",
    },
  } satisfies PageMeta,

  hero: {
    // The lockup: the full logo (name and tagline, from `BRAND`) is the h1 and
    // the descriptor sits under it. The share image (public/og-default.svg)
    // and its alt (site/meta.ts) say the same words.
    lockup: {
      descriptor: "A family care journal, made by caregivers who've been there.",
      link: ["made by", "caregivers who've been there"],
    },
    lead: "How they slept, what the doctor said, which medication changed: write it down once and everyone helping can see it. Nobody has to retell the story. Nothing gets lost in the group chat.",
    note: PRICE_LINE,
    primary: { label: "Ask to join", href: MARKETING_LINKS.waitlist },
    secondary: { label: layoutContent.header.demo, href: MARKETING_LINKS.demo },
    tertiary: { label: "Have an access code?", href: MARKETING_LINKS.join },
  } satisfies HeroContent,

  // The words are in `site/easyEntry.ts`, which the Features page shows too.
  tour: {
    id: "see-it",
    heading: easyEntry.heading,
    intro: easyEntry.lead,
    all: easyEntry.more,
    views: easyEntryViews(easyEntryWays),
  } satisfies TourContent,

  // Beside the promise: the founders' opening lines (`about/story.ts`) and the link to the rest of it.
  story: { link: "Our story" },

  promise: {
    id: "privacy-promise",
    heading: "Our privacy promise",
    body: "Your care journal belongs to your family, not to us. Download a copy or delete it whenever you choose. No ads or trackers. We never sell your information or use your care notes to train AI.",
    policy: "Read our privacy policy",
  },

  // The price band: home's own promise, `HOME_PRICE_PROMISE` (site/price.ts); the FAQ's cost answer reads `PRICE_PROMISE`.
  price: {
    id: "free-for-families",
    heading: PRICE_HEADLINE,
    body: HOME_PRICE_PROMISE,
  },

  // The demo build's start page (DemoStart.tsx), which takes the place of the whole page.
  demoStart: {
    title: "Try the Caretook demo",
    intro:
      "A private demo with made-up families, just for you. Enter your email address and we'll send a link to open it.",
    /** Below the button, in the warning color. */
    warning:
      "Please don't enter real health information: expect everything here to be deleted every few days.",
    email: "Email",
    /** The privacy page quotes its first words. */
    joinWaitlist:
      "Ask to join Caretook: we review each request and email you when your family can start. Otherwise, you'll ONLY get your demo link.",
    submit: "Email me a link",
    sending: "Sending…",
    sentHeading: "Check your inbox",
    /** On /sign-in, when the app sent a visitor there signed out. */
    ended:
      "You're signed out. The demo may have been cleared, or your session ended. Enter your email address to open it again.",
    sent: (address: string) =>
      `We've sent a link to ${address}. Open it to start your demo. If it doesn't come, check your spam folder.`,
  },

  waitlist: {
    id: "waitlist",
    heading: "Help shape Caretook",
    body: "Try Caretook with your family and tell us what could work better. We review each request and email you when your family can start. We won't send you anything else.",
    close: "Close",
    form: {
      email: { label: "Email" },
      optional: "Optional",
      firstName: { label: "First name" },
      caringFor: { label: "Who do you care for?", none: "Choose one" },
      heardFrom: { label: "How did you hear about Caretook?" },
      submit: "Ask to join",
      sending: "Joining…",
      thanks: {
        heading: "Thanks, we have your request.",
        body: "We review each request and will email you when your family can start. If you signed up before, we've updated your details.",
      },
    },
  } satisfies WaitlistDialogContent,
};

export type HomeContent = typeof homeContent;

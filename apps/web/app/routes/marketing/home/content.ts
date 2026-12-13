import { BRAND } from "../../../components/brand/name";

import type {
  CtaBandContent,
  FeatureGridContent,
  GalleryContent,
  HeroContent,
  PageMeta,
  PromiseContent,
  StepsContent,
  WaitlistBandContent,
} from "../sections/types";
import { MARKETING_LINKS } from "../site/pages";
import { HOME_PRICE_PROMISE, PRICE_HEADLINE } from "../site/price";

/**
 * Home page copy (draft: the user edits it). Change the words here; the
 * layout is in the section components and `route.tsx`.
 */
export const homeContent = {
  meta: {
    title: `${BRAND.name}: ${BRAND.tagline}`,
    description:
      "Caretook, the free shared care journal: a place to keep track of a loved one's care, with daily notes, symptoms and vitals, medications and visits. On any phone, even offline.",
  } satisfies PageMeta,

  compact: {
    betaTitle: "Help shape Caretook",
    betaBody: "Try Caretook with your family and tell us what could work better.",
    close: "Close",
    title: "A look inside Caretook",
    all: "Explore all features",
    privacy:
      "Your data is yours. You can download a copy or delete it all with a few clicks. No ads or trackers. We never sell your information or use your care notes to train AI.",
    policy: "Read our privacy policy",
    views: [
      {
        label: "Timeline",
        body: "See how the day went, from the morning’s blood pressure reading to the last visit.",
      },
      { label: "Medications", body: "See what’s due and mark each dose as given, skipped or refused." },
      { label: "Planner", body: "Keep visits and tasks in one place, with a name next to each one." },
      {
        label: "Jot",
        body: "Write one line about a walk and a blood pressure reading. Jot turns it into two entries for you to review.",
      },
    ],
  },
  hero: {
    // The lockup: the full logo (name and tagline, from `BRAND`) is the h1 and
    // the descriptor sits under it. The share image (public/og-default.svg)
    // and its alt (site/meta.ts) say the same words.
    lockup: {
      descriptor: "A family care journal, made by caregivers who've been there.",
      link: ["made by", "caregivers who've been there"],
    },
    lead: "How they slept, what the doctor said, which medication changed: write it down once and everyone helping can see it. Nobody has to retell the story three times.",
    primary: { label: "Join the waitlist", href: MARKETING_LINKS.waitlist },
    secondary: { label: "Have an access code?", href: MARKETING_LINKS.join },
  } satisfies HeroContent,

  helps: {
    id: "what-it-helps-with",
    heading: "What Caretook helps with",
    intro: "The things families end up texting each other about, in one calm place.",
    items: [
      {
        icon: "timeline",
        title: "One shared timeline",
        body: "Log what happened today: a symptom, a reading or a visit, in a few taps. Everyone in the family sees the same timeline, in order.",
      },
      {
        icon: "quickEntry",
        title: "Just jot it down",
        body: 'On a hard day, one line is enough. Type or say "walked to the mailbox, bp 128/76" and Caretook saves a note and a reading.',
      },
      {
        icon: "notes",
        title: "Notes written together",
        body: "Take notes at a visit while your brother adds what he heard on the phone. You both see the note as it's written.",
      },
      {
        icon: "medications",
        title: "Medications and doses",
        body: "One list of what they take, a schedule for today, and one tap to log a dose as given, skipped or refused.",
      },
      {
        icon: "planner",
        title: "A planner you share",
        body: 'Appointments and todos, each with a name on it. Anyone can claim an open one with "I\'ll take it", so the next time someone asks "How can I help?", the answer\'s already there.',
      },
      {
        icon: "print",
        title: "On paper, too",
        body: "Print a care booklet with a weekly dose chart for anyone who'd rather use a pen. If you connect Claude or ChatGPT, a photo of the filled-in chart logs that information.",
      },
    ],
  } satisfies FeatureGridContent,

  gallery: {
    id: "see-it",
    heading: "See it on a phone",
    shots: [
      {
        name: "timeline-rows",
        alt: "Grandma Edie's timeline: the Today card with her latest blood pressure, the next event, the evening medicines and one overdue todo, then today's entries.",
        caption: "The shared timeline",
      },
      {
        name: "note-full",
        alt: "A note titled Phone call with Maria about today, open on its own page, with her morning written up: when she got up, how she slept, breakfast and her pills.",
        caption: "A note written together",
      },
      {
        name: "quick-entry",
        alt: "Jot with one typed line, read as two entries to save: a note about walking to the mailbox with the walker and a blood pressure reading of 128/76.",
        caption: "Jot it down",
      },
    ],
  } satisfies GalleryContent,

  steps: {
    id: "how-it-works",
    heading: "How it works",
    items: [
      {
        title: "Start a care group",
        body: "One shared space for the person you care for.",
      },
      {
        title: "Invite family",
        body: "Add only the people your loved one agrees to share with, as caretakers or viewers.",
      },
      {
        title: "Log from a phone, or on paper",
        body: "Add a note, a reading or a dose in seconds, even with no signal: it syncs when you're back online. Or print the care booklet and mark doses by hand.",
      },
    ],
  } satisfies StepsContent,

  promise: {
    id: "privacy-promise",
    heading: "Our privacy promise",
    lead: "Your family's health information belongs to your family.",
    items: [
      { icon: "noAds", title: "No ads", body: "We never show ads, and never will." },
      { icon: "notSold", title: "Never sold", body: "We don't sell or rent your information to anyone." },
      {
        icon: "noTrackers",
        title: "No trackers",
        body: "No advertising or analytics tools can see your care data.",
      },
      {
        icon: "noAiTraining",
        title: "Not for AI training",
        body: "Caretook doesn't use AI on your information or train on it. If you connect your own assistant, what it reads goes to the company you chose, under its terms.",
      },
      {
        icon: "delete",
        title: "Yours to delete",
        body: "Delete your account yourself, any time. What you added to a shared care group stays with the group.",
      },
    ],
  } satisfies PromiseContent,

  // The price band: home's own promise, `HOME_PRICE_PROMISE` (site/price.ts); the FAQ's cost answer reads `PRICE_PROMISE`.
  price: {
    id: "free-for-families",
    heading: PRICE_HEADLINE,
    body: HOME_PRICE_PROMISE,
    actions: [],
  } satisfies CtaBandContent,

  waitlist: {
    id: "waitlist",
    heading: "Join the waitlist",
    body: "We're letting families in a few at a time. Leave your email and we'll tell you when there's room for yours. We won't send you anything else.",
    form: {
      email: { label: "Email" },
      optional: "Optional",
      firstName: { label: "First name" },
      caringFor: { label: "Who do you care for?", none: "Choose one" },
      heardFrom: { label: "How did you hear about Caretook?" },
      submit: "Join the waitlist",
      sending: "Joining…",
      thanks: {
        heading: "Thanks, you're on the list.",
        body: "We'll email you when there's room for your family. If you signed up before, we've updated your details.",
      },
    },
    actions: [{ label: "Have an access code?", href: MARKETING_LINKS.join }],
  } satisfies WaitlistBandContent,
};

export type HomeContent = typeof homeContent;

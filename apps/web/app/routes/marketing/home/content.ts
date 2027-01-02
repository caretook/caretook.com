import { BRAND } from "../../../components/brand/name";

import { layoutContent } from "../layout/content";
import type {
  AppBandContent,
  HeroContent,
  JotContent,
  PageMeta,
  TourContent,
  WaitlistDialogContent,
} from "../sections/types";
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
      title: "Jot it down once. Everyone helping can see it.",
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
    lead: "How they slept, what the doctor said, which medication changed: jot it down once and everyone helping can see it. Nobody has to retell the story.",
    note: PRICE_LINE,
    primary: { label: "Ask to join", href: MARKETING_LINKS.waitlist },
    secondary: { label: layoutContent.header.demo, href: MARKETING_LINKS.demo },
    tertiary: { label: "Have an access code?", href: MARKETING_LINKS.join },
  } satisfies HeroContent,

  // The app's own offer, after Jot's section: only while a store lists the app (AppBand.tsx).
  app: {
    id: "get-the-app",
    heading: "Get the app",
    haveHeading: "You have the app",
    open: "Open the app",
    body: "Say it or snap it, and Jot fills it in.",
    /** Beside the code, on a computer. */
    code: "Point your phone's camera here",
    codeAlt: "A code that opens the app's page in your phone's store",
  } satisfies AppBandContent,

  // A picture holds the film's place, in its size, until the film is in.
  jot: {
    id: "jot-it",
    heading: "We wanted an easier way",
    body: [
      "The 6am pills. The blood pressure you meant to write down. “How's Mom?” again.",
      "We've been there. So we built Jot to ask as little of you as we could: say it, take a photo, or add a PDF, and it's written down for everyone helping.",
    ],
    film: {
      stillAlt: "“So we made one.” Under the words, Jot's round button, over a small house in the mountains.",
      label: "Video: We wanted an easier way",
      play: "Watch the video",
      captions: "English",
      share: { label: "Share", copied: "Link copied", byHand: "Copy this link:" },
      sound: { on: "Turn sound on", off: "Turn sound off" },
      story: {
        heading: "Read what the video shows",
        // The words in quotes are the ones drawn in the film, in their order.
        body: [
          "The video is a drawn story, not quite two minutes long, with piano music and no talking.",
          "It's dark out. “We've been family caregivers, too.” In her kitchen, a woman fills a pill box for the week. “The pills at 6am.” She writes a blood pressure, 128/76, on the back of an envelope. “The notes on an envelope.” While she washes a cup, three messages light up her phone: “How's Mom?” “Did she eat?” “What did the doctor say?” Then she rests her arms on the table, next to a tall stack of papers. “You're always doing so much.”",
          "The sun comes up. “We wanted an easier way. So we made one.” Jot's round button appears.",
          "“Jot it out loud.” Out walking with her mom, she tells her phone, “She walked to the mailbox,” and saves it. “Jot it with a photo.” She takes pictures of a blood pressure monitor, an oxygen reading and a thermometer, and the numbers are filled in for her.",
          "“Rather use a pen? Keep using it.” She writes 8:00 next to “Morning meds” on a Caretook sheet, takes a picture of it, and it's saved.",
          "“And all that paperwork? You can jot that, too.” A picture of a pill bottle becomes a medication with its directions. A picture of a list of doctors becomes their phone numbers. “Drag in your PDFs.” On a laptop, she drops in discharge papers, doctor's orders and a lab report, and Jot lists what's in each one.",
          "“Jot it down once.” Two people, one eating a sandwich in a parked truck and one riding a train, see the blood pressure and the walk on their own phones. “Everyone's caught up.” She puts her phone face down, and she and her mom drink coffee and read a letter together.",
          "“We made Caretook so you could spend less time keeping track of care. And more time enjoying the good days.” The video ends on Caretook's name and “Care, taken.”",
        ],
      },
    },
  } satisfies JotContent,

  tour: {
    id: "see-it",
    heading: "A look inside Caretook",
    all: "Explore all features",
    // The phone's bottom bar: its items, in its order (content.test.ts holds them to it).
    views: [
      {
        id: "timeline",
        label: "Timeline",
        body: ["See how every day went, from the morning’s blood pressure reading to the last appointment."],
        image: {
          name: "timeline-rows",
          alt: "Grandma Edie's timeline: a line for today with one overdue todo, her latest blood pressure and one event, then today's entries.",
        },
      },
      {
        id: "planner",
        label: "Planner",
        body: ["Keep appointments and tasks in one place, so everyone knows who's doing what."],
        image: {
          name: "planner",
          alt: "The Planner's upcoming list, todos and events together: groceries to pick up, physical therapy and dinner at Aunt June's today, then a call to the pharmacy and a cardiology follow-up tomorrow, each with who's on it.",
        },
      },
      {
        id: "jot",
        label: "Jot",
        body: [
          "Say it, type it, snap a photo, or add a PDF. Jot sorts out the medications, appointments, readings, and lab results.",
        ],
        image: {
          name: "quick-entry",
          alt: "Jot with one typed line, read as two entries to save: a note about walking to the mailbox with the walker and a blood pressure reading of 128/76. Under them, five papers it has read, to check: a lab report, a medication list, an omeprazole label, a PDF of paperwork, and a page of contacts.",
        },
      },
      {
        id: "medications",
        label: "Medications",
        body: ["Know what they take and why, what's due next, and who gave the last dose."],
        image: {
          name: "medications",
          alt: "Grandma Edie's medication schedule for today: the Morning round done, with who gave it, the Evening round next with a Given all button, an eye drop at bedtime, and acetaminophen as needed.",
        },
      },
      {
        id: "providers",
        label: "Contacts",
        body: [
          "Every doctor, pharmacy, and helper in one list, with a button to call, directions, and your notes.",
        ],
        image: {
          name: "providers",
          alt: "Grandma Edie's contacts: her pharmacy, her doctors, her home and the people who help, from A to Z, most with a call button.",
        },
      },
    ],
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

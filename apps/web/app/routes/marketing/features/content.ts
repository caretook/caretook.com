import type {
  CtaBandContent,
  PageMeta,
  PageIntroContent,
  ShowcaseContent,
  ShowcaseGroupContent,
} from "../sections/types";
import { MARKETING_LINKS } from "../site/pages";

/**
 * Features page copy. The words are the user's (2026-12-13, B-2060): copy them
 * letter for letter, never reword. Change them here; the layout is in the
 * section components and `route.tsx`. Screenshots are named
 * from `site/screenshots.ts`, with alt text saying what each one shows.
 *
 * Every block says only what the app does today, written from its area doc
 * (docs/domain/). Nothing is listed as coming.
 */
export const content = {
  meta: {
    title: "Features",
    description:
      "What's in Caretook, the free shared care journal: a timeline, logging in seconds, an easy mode, a printable care booklet, notes written together, medications, todos, providers and sharing.",
  } satisfies PageMeta,

  intro: {
    heading: "Everything your family needs to track, in one place",
    lead: "One shared place for what happened today, what they take and what's coming up, so everyone helping is working from the same facts.",
  } satisfies PageIntroContent,

  groups: [
    {
      id: "the-day",
      heading: "Day to day",
      intro: "From daily routines to gradual changes, see the whole picture of how they're doing.",
      sections: [
        {
          id: "timeline",
          label: "Timeline",
          icon: "timeline",
          heading: "One shared timeline",
          paragraphs: [
            "Catch up on today or look back through weeks of notes, symptoms and readings to see what’s changed. Each entry shows who added it and when.",
          ],
          image: {
            name: "timeline-rows",
            alt: "Grandma Edie's timeline on a phone: the Today card with her latest blood pressure, the next event, the evening medicines and one overdue todo, then today's entries: a lunch note, knee pain, physical therapy and a blood pressure reading.",
          },
        },
        {
          id: "quick-entry",
          label: "Jot",
          icon: "quickEntry",
          heading: "Jot it down, typed or spoken",
          paragraphs: [
            "A walk and a blood pressure reading can fit in one sentence. Jot turns it into two entries for you to review.",
          ],
          image: {
            name: "quick-entry",
            alt: "Jot open on a phone with one typed line, read as two entries to save: a note about walking to the mailbox with the walker and a blood pressure reading of 128/76.",
          },
        },
        {
          id: "symptoms",
          label: "Symptoms",
          icon: "symptoms",
          heading: "Symptoms, rated 0 to 10",
          paragraphs: [
            "When the doctor asks if the pain is getting worse, you can compare today’s rating with last week’s.",
          ],
          image: {
            name: "symptoms",
            alt: "Grandma Edie's timeline on a phone, filtered to symptoms: knee pain rated 4 out of 10 today, dizziness rated 2, fatigue, and an earlier knee pain rated 6, each under its day.",
          },
        },
        {
          id: "vitals",
          label: "Vitals",
          icon: "vitals",
          heading: "Vitals at a glance",
          paragraphs: [
            "See the latest blood pressure, blood sugar and other readings at a glance, along with when each was taken.",
          ],
          image: {
            name: "vitals",
            alt: "Every latest vital opened above the timeline: blood pressure, heart rate, oxygen, temperature, bowel movement, urine, sleep, weight, blood sugar and breathing rate, each with how long ago it was taken.",
          },
        },
        {
          id: "care-periods",
          label: "Care periods",
          icon: "carePeriods",
          heading: "Home, hospital, rehab: where they are now",
          paragraphs: ["See how long they’ve been home and when they were last in the hospital or rehab."],
          image: {
            name: "care-periods",
            alt: "Where Grandma Edie's care has been: at home now on day 15, after a short planned hospital stay for her knee and five days in rehab.",
          },
        },
      ],
    },
    {
      id: "meds",
      heading: "Medications",
      sections: [
        {
          id: "medications",
          label: "Medications",
          icon: "medications",
          heading: "Medications and doses",
          paragraphs: [
            "When someone else takes over, one shared schedule shows which doses have already been given and what’s due next.",
          ],
          image: {
            name: "medications",
            alt: "Grandma Edie's medication schedule for today: the Morning and Evening med times, each with a Given all button, an eye drop at bedtime, and acetaminophen as needed.",
          },
        },
      ],
    },
    {
      id: "planning",
      heading: "Visits and planning",
      intro: "Know who’s going to the visit, what the doctor said and who’s following up.",
      sections: [
        {
          id: "notes-together",
          label: "Notes",
          icon: "notes",
          // Merged in: "See who's writing right now".
          alsoAt: ["live-now"],
          heading: "Notes, written together",
          paragraphs: [
            "You and your sister can write in the same note during a visit, even if one of you joins by phone.",
          ],
          image: {
            name: "live-note",
            alt: "An event titled Family lunch at the lake, open on a phone: today at 4:30 PM at the lake house, with the plans for the day, and the initials of the other person writing it at the top.",
          },
        },
        {
          id: "planner",
          label: "Planner",
          icon: "planner",
          // Merged in: "In your own calendar, with reminders".
          alsoAt: ["calendars"],
          heading: "A planner you share",
          paragraphs: [
            "See upcoming visits in the calendar you already use. Before each visit, catch up on what’s changed since you last saw that provider.",
          ],
          image: {
            name: "planner",
            alt: "The Planner's upcoming list: today's and tomorrow's todos together with a weekly walking group event at the senior center.",
          },
        },
        {
          id: "todos",
          label: "Todos",
          icon: "todos",
          heading: "What needs doing, and who's got it",
          paragraphs: [
            "When someone offers to help, they can see what’s still open and take a task like picking up a prescription.",
          ],
          image: {
            name: "todos",
            alt: "The shared todo list by day: pick up groceries and the walker today, call the pharmacy tomorrow, each with who it's assigned to.",
          },
        },
        {
          id: "providers",
          label: "Providers",
          icon: "providers",
          heading: "Providers and contacts",
          paragraphs: [
            "Anyone helping can find the right number for the doctor or pharmacy without waiting for a reply in the family chat.",
          ],
          image: {
            name: "providers",
            alt: "Grandma Edie's provider directory: her pharmacy, doctors, family medicine practice, home health aide and hospital, each with a call button.",
          },
        },
      ],
    },
    {
      id: "helpers",
      heading: "Everyone who helps",
      intro: "Some relatives help every day. Others just want to know how things are going.",
      sections: [
        {
          id: "sharing",
          label: "Sharing",
          icon: "invite",
          heading: "Family, with the right access",
          paragraphs: [
            "With your loved one’s permission, invite relatives to follow along or help keep the journal up to date.",
          ],
          image: {
            name: "members",
            alt: "Grandma Edie's timeline as a family member with an easy viewer's role sees it: the next event and today's entries, with nothing to add or change.",
          },
        },
        {
          id: "easy-mode",
          label: "Easy mode",
          icon: "easyMode",
          heading: "An easy mode, for anyone who finds apps hard",
          paragraphs: [
            "A simpler screen puts today’s tasks and four large buttons up front for relatives who find apps hard to use.",
          ],
          image: {
            name: "easy-mode",
            alt: "The timeline in Easy mode: the next event, large buttons for her medicines, sleep, a note about her day and bowel movement, a box to jot down what happened, then today's entries.",
          },
        },
        {
          id: "booklet",
          label: "Booklet",
          icon: "print",
          heading: "A care booklet, for anyone who'd rather use paper",
          paragraphs: [
            "A printed booklet keeps emergency contacts close at hand and gives everyone a weekly dose chart they can mark by hand.",
          ],
          // The printed page is always white, so its light and dark files are the same picture (one hash).
          image: {
            name: "booklet",
            alt: "The care booklet's weekly medication chart for Grandma Edie: each morning, evening and bedtime dose by day of the week, with boxes to mark given, skipped or refused, and spaces to write the time of a medicine taken only when needed.",
          },
        },
        {
          id: "profile",
          label: "Profile",
          icon: "profile",
          heading: "A profile of the person you care for",
          paragraphs: [
            "When a new doctor asks about allergies, insurance or medical history, the details are all on one page.",
          ],
          image: {
            name: "profile",
            alt: "Grandma Edie's profile: her name, birthday and age, blood type, language, allergies and her conditions with when each began.",
          },
        },
      ],
    },
    {
      id: "good-to-know",
      heading: "Good to know",
      intro: "Catch up before a visit, even when you’re short on time.",
      sections: [
        {
          id: "offline",
          label: "Offline",
          icon: "offline",
          heading: "Works with no signal",
          paragraphs: [
            "Even in a waiting room with no signal, you can read and add notes. Your changes sync when you’re back online.",
          ],
          image: {
            name: "offline",
            alt: "Grandma Edie's timeline on a phone while offline: an Offline badge in the header and a banner saying changes save on the device and sync on reconnecting, with today's entries still showing.",
          },
        },
        {
          id: "search",
          label: "Search",
          icon: "search",
          heading: "Find anything",
          paragraphs: [
            "Find the first mention of a symptom or what the doctor said, even if you don’t remember the date.",
          ],
          image: {
            name: "search",
            alt: "Search results for pressure in Grandma Edie's care group: tag filters, then her primary care doctor and her blood pressure medicine, each with its Blood pressure tag.",
          },
        },
        {
          id: "assistants",
          label: "AI assistants",
          icon: "assistant",
          heading: "Connect your own Claude or ChatGPT",
          paragraphs: [
            "If a group owner enables it, Claude or ChatGPT can help you catch up before a visit. The AI provider receives what it reads under its own terms. Caretook itself doesn't use AI on your information.",
          ],
          image: {
            name: "assistants",
            alt: "A chat with Claude, connected to Caretook: asked what changed with Grandma Edie this week, it answers from the family's timeline with her doctor's visit, afternoons of confusion, new ankle swelling and some good news, and a refill due in about five days.",
          },
        },
      ],
    },
  ] satisfies ShowcaseGroupContent[],

  cta: {
    id: "get-started",
    heading: "Ready when your family is",
    body: "Caretook is free for families. Join the waitlist, or use your access code if you have one.",
    actions: [
      { label: "Join the waitlist", href: MARKETING_LINKS.waitlist },
      { label: "Have an access code?", href: MARKETING_LINKS.join },
    ],
  } satisfies CtaBandContent,
};

export type FeaturesContent = typeof content;

/** Every section on the page, in order, whichever group it's in. */
export const featureSections = content.groups.flatMap((g): ShowcaseContent[] => g.sections);

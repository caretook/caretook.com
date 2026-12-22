import { layoutContent } from "../layout/content";
import type {
  CtaBandContent,
  PageMeta,
  PageIntroContent,
  ShowcaseContent,
  ShowcaseGroupContent,
} from "../sections/types";
import { MARKETING_LINKS } from "../site/pages";
import { PRICE_LINE } from "../site/price";

/**
 * Features page copy. The words are the user's (2026-12-13, B-2060; the
 * Medications tour and the booklet 2026-12-14; an event is an "appointment"
 * here, 2026-12-17): copy them letter for letter, never reword. Change them here; the layout is in the
 * section components and `route.tsx`. Screenshots are named
 * from `site/screenshots.ts`, with alt text saying what each one shows.
 *
 * Every block says only what the app does today, written from its area doc
 * (docs/domain/). Nothing is listed as coming.
 */
export const content = {
  meta: {
    title: "Features: care notes, medications, appointments",
    description:
      "What's in Caretook, the free shared care journal: a timeline, logging in seconds, an easy mode, a printable care booklet, notes written together, medications, todos, providers and sharing.",
  } satisfies PageMeta,

  intro: {
    heading: "Everything your family needs to track, in one place",
    lead: "One shared place for what happened today, what they take, and what's coming up, so everyone helping is working from the same facts.",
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
          heading: "One shared timeline",
          paragraphs: [
            "Catch up on today or look back through weeks of notes, symptoms, and readings to see what’s changed. Each entry shows who added it and when.",
          ],
          image: {
            name: "timeline-rows",
            alt: "Grandma Edie's timeline on a phone: a line for today with one overdue todo, her latest blood pressure and one event, then today's entries: a plan for the day, acetaminophen given, a stiff knee, the morning medicines and breakfast.",
          },
        },
        {
          id: "quick-entry",
          label: "Jot",
          heading: "Jot it down the way you’d say it",
          paragraphs: [
            "Type a line, or use your phone’s dictation, and it all goes in one box. Jot sorts the vital reading, the symptom, and the note into the right records for you to check.",
          ],
          image: {
            name: "quick-entry",
            alt: "Jot open on a phone with one typed line, read as two entries to save: a note about walking to the mailbox with the walker and a blood pressure reading of 128/76.",
          },
        },
        {
          id: "symptoms",
          label: "Symptoms",
          heading: "Symptoms, rated 0 to 10",
          paragraphs: [
            "When the doctor asks if a symptom is getting worse, you can compare today’s rating with last week’s.",
          ],
          image: {
            name: "symptoms",
            alt: "Grandma Edie's timeline on a phone, filtered to symptoms: a stiff knee rated 2 out of 10 today, confusion rated 3 and knee pain rated 4 yesterday, then fatigue and dizziness, each under its day.",
          },
        },
        {
          id: "vitals",
          label: "Vitals",
          heading: "Vitals at a glance",
          paragraphs: [
            "See the latest blood pressure, blood sugar, and other readings at a glance, along with when each was taken.",
          ],
          image: {
            name: "vitals",
            alt: "The Today card opened to every latest vital: blood pressure, heart rate, sleep, bowel movement, urine, temperature, oxygen, blood sugar, weight and breathing rate, each with how long ago it was taken, above the timeline filtered to vitals.",
          },
        },
        {
          id: "care-periods",
          label: "Care periods",
          heading: "Home, hospital, rehab: where they are now",
          paragraphs: ["See how long they’ve been home and when they were last in the hospital or rehab."],
          image: {
            name: "care-periods",
            alt: "Where Grandma Edie's care has been: at home now on day 15, after two days in the hospital, in orthopedics, and five days in rehab.",
          },
        },
      ],
    },
    {
      id: "meds",
      heading: "Medications",
      intro: "Everyone helping can see what was given, what changed, and what each one is for.",
      sections: [
        {
          id: "medications",
          label: "Today",
          heading: "What's been given, and what's next",
          paragraphs: [
            "See what's due, what's been given, and who gave it. Mark the whole morning round given with one tap.",
          ],
          image: {
            name: "medications",
            alt: "Grandma Edie's medication schedule for today: the Morning round done, with who gave it, the Evening round next with a Given all button, an eye drop at bedtime, and acetaminophen as needed.",
          },
        },
        {
          id: "med-schedules",
          label: "Schedules",
          heading: "A schedule that fits real life",
          paragraphs: [
            "Twice a day, every six hours, or only when needed. Caretook warns you if it's too soon for another dose.",
          ],
          image: {
            name: "med-schedules",
            alt: "Grandma Edie's Med times, one of each kind: Morning at 8:00 AM and Evening at 8:00 PM, eye drops every 6 hours, and knee pain medicine as needed, up to 4 a day and at least 6 hours apart.",
          },
        },
        {
          id: "med-details",
          label: "Details",
          heading: "What each one is for",
          paragraphs: [
            "Keep the reason, the prescriber, the pharmacy, and the refills left together, so anyone can answer the doctor's questions.",
          ],
          image: {
            name: "med-details",
            alt: "One medication's page: metformin, a prescription taken morning and evening for type 2 diabetes, with her penicillin allergy, the prescriber and pharmacy, each with a call button, and 2 refills left.",
          },
        },
        {
          id: "med-changes",
          label: "Changes",
          heading: "What's new, what's stopped",
          paragraphs: [
            "Every start, stop, and dose change is on the timeline, ready for the next appointment.",
          ],
          image: {
            name: "med-changes",
            alt: "Grandma Edie's timeline filtered to medication changes: calcium with vitamin D started, oxybutynin discontinued because of side effects, and lisinopril raised from 5 mg to 10 mg, each under its day.",
          },
        },
      ],
    },
    {
      id: "planning",
      heading: "Appointments and planning",
      intro: "Know who’s going to the appointment, what the doctor said, and who’s following up.",
      sections: [
        {
          id: "notes-together",
          label: "Notes",
          // Merged in: "See who's writing right now".
          alsoAt: ["live-now"],
          heading: "Notes, written together",
          paragraphs: [
            "You and your sister can write in the same note during an appointment or a phone call, even if you’re miles apart.",
          ],
          image: {
            name: "live-note",
            alt: "An event titled Family lunch at the lake house, open on a phone: the time, the place and the plans for the day, with the initials of the other person writing it at the top.",
          },
        },
        {
          id: "planner",
          label: "Planner",
          // Merged in: "In your own calendar, with reminders".
          alsoAt: ["calendars"],
          heading: "A planner you share",
          paragraphs: [
            "See what’s coming up and who’s going. Before you walk in, catch up on what’s changed since you last saw that doctor.",
          ],
          image: {
            name: "planner",
            alt: "The Planner's upcoming list, todos and events together: groceries to pick up, physical therapy and dinner at Aunt June's today, then a call to the pharmacy and a cardiology follow-up tomorrow, each with who's on it.",
          },
        },
        {
          id: "todos",
          label: "Todos",
          heading: "What needs doing, and who's got it",
          paragraphs: [
            "When someone asks how they can help, the answer is already there. They take something off the list, and everyone sees it’s covered.",
          ],
          image: {
            name: "todos",
            alt: "The shared todo list by day: a flu shot to book, one day overdue, then today's groceries, nightlight bulbs, a call to June and the walker to pick up, each with who it's assigned to or a button to take it.",
          },
        },
        {
          id: "providers",
          label: "Providers",
          heading: "Providers and contacts",
          paragraphs: [
            "Don’t dig through the family chat for the cardiologist’s number. Call from here, then check when you were last there and what was said.",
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
          heading: "A care booklet, for anyone who'd rather use paper",
          paragraphs: [
            "Print the pages you need and fill them in by hand: doses, meals, symptoms, todos, and notes from each appointment. Emergency contacts and their daily routine are in there too.",
          ],
          // The printed page is always white, so its light and dark files are the same picture (one hash).
          image: {
            name: "booklet",
            alt: "Four pages of Grandma Edie's care booklet fanned out: in front, the Timeline page, with blank rows for the time, pain, temperature, blood pressure, meals, fluids, symptoms and notes, and a box for the next person; behind it, the as-needed doses, the weekly medication chart and the todo list.",
          },
        },
        {
          id: "profile",
          label: "Profile",
          heading: "A profile of the person you care for",
          paragraphs: [
            "When a new doctor asks about allergies, insurance, or medical history, the details are all on one page.",
          ],
          image: {
            name: "profile",
            alt: "Grandma Edie's profile: her name, birthday and age, blood type, language, address, a penicillin allergy and the start of the section on her conditions.",
          },
        },
      ],
    },
    {
      id: "good-to-know",
      heading: "Good to know",
      intro: "Catch up before an appointment, even when you’re short on time.",
      sections: [
        {
          id: "offline",
          label: "Offline",
          heading: "Works with no signal",
          paragraphs: [
            "Lose signal and almost nothing changes. Read the whole journal, log doses, and take notes, and it all syncs when you’re back online.",
          ],
          image: {
            name: "offline",
            alt: "Grandma Edie's timeline on a phone while offline: a crossed-out cloud in the header and a banner saying changes save on the device and sync on reconnecting, with today's entries still showing.",
          },
        },
        {
          id: "search",
          label: "Search",
          heading: "Find anything",
          paragraphs: [
            "You know somebody wrote it down, just not when. One word finds it, whether it’s in a note, an appointment, or a todo.",
          ],
          image: {
            name: "search",
            alt: "Search results for pressure in Grandma Edie's care group: her primary care doctor and her blood pressure medicine, each with its Blood pressure tag, then high blood pressure among her conditions.",
          },
        },
        {
          id: "assistants",
          label: "AI assistants",
          heading: "Connect your own Claude or ChatGPT",
          paragraphs: [
            "Ask your own Claude or ChatGPT how the week went, and it answers from your family’s journal. It’s off until a group owner turns it on.",
          ],
          image: {
            name: "assistants",
            alt: "A chat with Claude, connected to Caretook: asked what changed with Grandma Edie this week, it answers from the family's timeline with her doctor's appointment, afternoons of confusion, new ankle swelling and some good news, and a refill due in about five days.",
          },
        },
      ],
    },
  ] satisfies ShowcaseGroupContent[],

  cta: {
    id: "get-started",
    heading: "You don’t have to keep it all in your head",
    body: "We’re opening Caretook a few families at a time.",
    note: PRICE_LINE,
    actions: [
      { label: "Ask to join", href: MARKETING_LINKS.waitlist },
      { label: layoutContent.header.demo, href: MARKETING_LINKS.demo },
      { label: "Have an access code?", href: MARKETING_LINKS.join },
    ],
  } satisfies CtaBandContent,
};

export type FeaturesContent = typeof content;

/** Every section on the page, in order, whichever group it's in. */
export const featureSections = content.groups.flatMap((g): ShowcaseContent[] => g.sections);

import type {
  CtaBandContent,
  PageMeta,
  PageIntroContent,
  ShowcaseContent,
  ShowcaseGroupContent,
} from "../sections/types";
import { MARKETING_LINKS } from "../site/pages";

/**
 * Features page copy. The words are the user's (2026-12-11, B-1773): copy them
 * letter for letter, never reword. Change them here; the layout is in the
 * section components and `route.tsx`. Screenshots are named
 * from `site/screenshots.ts`, with alt text saying what each one shows.
 *
 * Every block says only what the app does today, written from its area doc
 * (docs/domain/); a block without a screenshot shows its icon alone. Nothing
 * is listed as coming.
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
      heading: "The day",
      sections: [
        {
          id: "timeline",
          icon: "timeline",
          heading: "One shared timeline",
          paragraphs: [
            "Everything about their day in one place, newest first, with who added it and when. Nobody has to ask what happened while they were at work.",
          ],
          image: {
            name: "timeline-rows",
            alt: "Grandma Edie's timeline on a phone: the Today card with her latest blood pressure, the next event, the evening medicines and one overdue todo, then today's entries: a lunch note, knee pain, physical therapy and a blood pressure reading.",
          },
        },
        {
          id: "quick-entry",
          icon: "quickEntry",
          heading: "Jot it down, typed or spoken",
          paragraphs: [
            "On a hard day, one line is enough. Type or say it the way you'd text it, and Caretook turns it into the right entries for you to check and save. It runs on your phone, so nothing you jot is sent to an AI service.",
          ],
          image: {
            name: "quick-entry",
            alt: "Jot open on a phone with one typed line, read as two entries to save: a note about walking to the mailbox with the walker and a blood pressure reading of 128/76.",
          },
        },
        {
          id: "symptoms",
          icon: "symptoms",
          heading: "Symptoms, rated 0 to 10",
          paragraphs: [
            "Log pain, nausea or confusion with how bad it is, from 0 to 10. When the doctor asks whether it's getting worse, you have dates and numbers instead of a guess.",
          ],
          image: {
            name: "symptoms",
            alt: "Grandma Edie's timeline on a phone, filtered to symptoms: knee pain rated 4 out of 10 today, dizziness rated 2, fatigue, and an earlier knee pain rated 6, each under its day.",
          },
        },
        {
          id: "vitals",
          icon: "vitals",
          heading: "Vitals at a glance",
          paragraphs: [
            "The latest blood pressure, blood sugar, weight and other readings sit at the top of the timeline, so you can answer “how have the numbers been?” without guessing. If a number looks unusual, Caretook asks you to double-check it.",
          ],
          image: {
            name: "vitals",
            alt: "Every latest vital opened above the timeline: blood pressure, heart rate, oxygen, temperature, bowel movement, urine, sleep, weight, blood sugar and breathing rate, each with how long ago it was taken.",
          },
        },
        {
          id: "care-periods",
          icon: "carePeriods",
          heading: "Home, hospital, rehab: where they are now",
          paragraphs: [
            "Record each move and the timeline counts the days. When someone asks how long the last hospital stay was, you have the answer.",
          ],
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
          icon: "medications",
          heading: "Medications and doses",
          paragraphs: [
            "One medication list the whole family shares, so the list you hand the emergency room matches the one at home. Today's schedule shows what's due and what's overdue, and logging a dose takes one tap.",
            "Caretook warns you when a medication's name matches a listed allergy, and checks with you before an as-needed medicine passes the daily maximum you set.",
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
      sections: [
        {
          id: "notes-together",
          icon: "notes",
          // Merged in: "See who's writing right now".
          alsoAt: ["live-now"],
          heading: "Notes, written together",
          paragraphs: [
            "Take notes at the appointment while your sister adds what she heard on the phone. You both see the words appear, and the visit ends up in one note instead of three text threads.",
          ],
          image: {
            name: "live-note",
            alt: "An event titled Family lunch at the lake, open on a phone: today at 4:30 PM at the lake house, with the plans for the day, and the initials of the other person writing it at the top.",
          },
        },
        {
          id: "planner",
          icon: "planner",
          // Merged in: "In your own calendar, with reminders".
          alsoAt: ["calendars"],
          heading: "A planner you share",
          paragraphs: [
            "Appointments and todos by day, in the calendar you already use. Before a visit, Caretook gathers what's changed since the last one with that provider: medications, readings and symptoms.",
          ],
          image: {
            name: "planner",
            alt: "The Planner's upcoming list: today's and tomorrow's todos together with a weekly walking group event at the senior center.",
          },
        },
        {
          id: "todos",
          icon: "todos",
          heading: "What needs doing, and who's got it",
          paragraphs: [
            "Call the pharmacy, book the follow-up, pick up the prescription. Put a name on a task, or leave it open for someone to claim with “I'll take it.” Appointments work the same way, with open roles like who's driving. When someone asks what they can do, tell them to look at what needs doing.",
          ],
          image: {
            name: "todos",
            alt: "The shared todo list by day: pick up groceries and the walker today, call the pharmacy tomorrow, each with who it's assigned to.",
          },
        },
        {
          id: "providers",
          icon: "providers",
          heading: "Providers and contacts",
          paragraphs: [
            "Every doctor, pharmacy and practice in one directory the family shares, so nobody digs for a phone number in the middle of a hard day.",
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
      sections: [
        {
          id: "sharing",
          icon: "invite",
          heading: "Family, with the right access",
          paragraphs: [
            "Invite only the people your loved one agrees to share with. Some add and edit; a relative who only wants to stay informed can follow along without changing anything.",
          ],
          image: {
            name: "members",
            alt: "Grandma Edie's timeline as a family member with an easy viewer's role sees it: the next event and today's entries, with nothing to add or change.",
          },
        },
        {
          id: "easy-mode",
          icon: "easyMode",
          heading: "An easy mode, for anyone who finds apps hard",
          paragraphs: [
            "A simpler screen: what's due now, their own todos and four big buttons. Give a relative an easy role and Caretook always opens that way for them.",
          ],
          image: {
            name: "easy-mode",
            alt: "The timeline in Easy mode: the next event, large buttons for her medicines, sleep, a note about her day and bowel movement, a box to jot down what happened, then today's entries.",
          },
        },
        {
          id: "booklet",
          icon: "print",
          heading: "A care booklet, for anyone who'd rather use paper",
          paragraphs: [
            "Not everyone helping wants an app. Print a booklet for the bedside or the fridge, with a weekly dose chart to mark by pen and an emergency sheet with who to call. If you connect Claude or ChatGPT, a photo of the filled-in chart logs that information.",
          ],
          // The printed page is always white, so its light and dark files are the same picture (one hash).
          image: {
            name: "booklet",
            alt: "The care booklet's weekly medication chart for Grandma Edie: each morning, evening and bedtime dose by day of the week, with boxes to mark given, skipped or refused, and spaces to write the time of a medicine taken only when needed.",
          },
        },
        {
          id: "profile",
          icon: "profile",
          heading: "A profile of the person you care for",
          paragraphs: [
            "The facts every intake desk asks for, on one page: birthday, conditions, allergies, insurance and emergency contacts in the order to call.",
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
      sections: [
        {
          id: "offline",
          icon: "offline",
          heading: "Works with no signal",
          paragraphs: [
            "Hospitals and waiting rooms often have poor reception. Caretook keeps a copy on your phone, so you can read, search and add entries anywhere, and it syncs when you're back online.",
          ],
          image: {
            name: "offline",
            alt: "Grandma Edie's timeline on a phone while offline: an Offline badge in the header and a banner saying changes save on the device and sync on reconnecting, with today's entries still showing.",
          },
        },
        {
          id: "search",
          icon: "search",
          heading: "Find anything",
          paragraphs: [
            "Search the whole record, including entries, medications, providers and todos, to find when something started or what a doctor said.",
          ],
          image: {
            name: "search",
            alt: "Search results for pressure in Grandma Edie's care group: tag filters, then her primary care doctor and her blood pressure medicine, each with its Blood pressure tag.",
          },
        },
        {
          id: "assistants",
          icon: "assistant",
          heading: "Connect your own Claude or ChatGPT",
          paragraphs: [
            "If you already use one, connect it to a care group and ask it to catch you up or help you prepare for an appointment. It's off until an owner turns it on. What it reads goes to the AI company you chose, under its terms; Caretook itself doesn't use AI on your information.",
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

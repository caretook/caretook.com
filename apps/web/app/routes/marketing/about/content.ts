import type { CtaBandContent, PageIntroContent, PageMeta, ProseContent } from "../sections/types";
import { MARKETING_LINKS, pagePath } from "../site/pages";

/**
 * About page copy. The founder story, bios and thanks are the founders' own
 * words: change them only on the user's word.
 * The co-founder is named Tedder, with no pronoun.
 * `content.es.ts` has it in Spanish; the sections are a tuple, so a translation
 * that leaves one out fails `typecheck`.
 */
export const content = {
  meta: {
    title: "About",
    description:
      "Why Caretook, the free shared care journal, exists: a calm, private place to keep track of a loved one's care together, and who's building it.",
  } satisfies PageMeta,

  intro: {
    heading: "About Caretook",
    lead: "Caring for someone is a family effort. Caretook gives that family one calm place to keep track of it, together.",
  } satisfies PageIntroContent,

  fathers: { tedder: "Tedder’s father", bo: "Bo’s father", placeholder: "Photo placeholder" },

  sections: [
    {
      id: "why",
      heading: "Why Caretook exists",
      paragraphs: [
        "When someone you love needs care, the details pile up fast: how they slept, what the doctor said, which reading looked off, who's taking them to Thursday's appointment. Most families keep track in group texts, paper notebooks and memory, and something always gets lost between siblings, shifts and visits.",
        "Caretook puts all of it on one shared timeline that everyone in the family can see and add to, from any phone, even with no signal. Notes from a visit are written together, so nobody has to retell the story three times.",
      ],
    },
    {
      id: "what-we-believe",
      heading: "What we believe",
      paragraphs: [
        "The person being cared for comes first. Their information is shared only with the people they agree to, and those people get only the access they need.",
        "Health information is private. We don't show ads, we don't sell data, no advertising or analytics tools can see your care data, and you can delete your account yourself.",
        "Caretaking is hard enough. Caretook should be calm, quick and plain-spoken, and it should work in a waiting room with one bar of signal.",
      ],
    },
    {
      id: "who",
      heading: "Our story",
      paragraphs: [
        "We're Bo and Tedder, partners in Mars Hill, North Carolina, and we've both been family caregivers.",
        "In early 2025, Tedder's father was diagnosed with stage IV lung cancer and died a few months later, with Tedder as caregiver to the end. Bo's father lived with multiple sclerosis for decades. Through his last two years, Bo's mother did the daily care, and Bo stood behind them both, speaking up for his father with his doctors and keeping the rest of life running, until he died in hospice in the fall of 2026.",
        "The illnesses were different, but the work was the same. We kept medical details straight, tracked medications, kept doctors and family on the same page, and made hard decisions without all the facts. The timeline, printable medication sheets and visit notes we pieced together with the help of Tedder's kid turned out to be the most useful things we had. When decision fatigue set in, bringing those notes to an AI assistant helped us think through the next choice.",
        "We came to it from different directions. Tedder brought clinical and disaster resilience training to the hard conversations and the crises. Bo brought twenty years of building software and the habit of turning a mess into a system. Between us, we could see how those rough tools could become something better, for families who don't have the time to build their own.",
        "We cared for each other through both losses. Caretook is the tool we wish we'd had the energy to build while we were in the middle of it. It's for any family managing long-term care, so the next one doesn't have to start from scratch.",
      ],
    },
    {
      id: "who-we-are",
      heading: "Who we are",
      paragraphs: [],
      subsections: [
        {
          heading: "Tedder, LCSW",
          label: "Co-founder",
          paragraphs: [
            "Master's degrees in social work and disaster resilience leadership from Tulane University.",
          ],
        },
        {
          heading: "Bo Davis",
          label: "Co-founder",
          paragraphs: ["Startup CTO who's spent 20 years building software and leading teams."],
        },
      ],
    },
    {
      id: "thanks",
      heading: "Special thanks",
      paragraphs: [],
      subsections: [
        {
          heading: "Kal Tedder",
          label: "Tedder's kid",
          paragraphs: [
            "Kal did much of the work on the first documents we kept, the timeline and medication sheets Caretook grew from.",
          ],
        },
      ],
    },
  ] satisfies [ProseContent, ...ProseContent[]],

  cta: {
    id: "talk-to-us",
    heading: "We'd like to hear from you",
    body: "Questions, ideas, or a story about caring for someone that we should hear? Write to us, or join the waitlist to try Caretook.",
    actions: [
      { label: "Contact us", href: pagePath("contact") },
      { label: "Join the waitlist", href: MARKETING_LINKS.waitlist },
    ],
  } satisfies CtaBandContent,
};

export type AboutContent = typeof content;

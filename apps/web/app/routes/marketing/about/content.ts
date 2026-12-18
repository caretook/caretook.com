import { layoutContent } from "../layout/content";
import type { CtaBandContent, PageIntroContent, PageMeta, ProseContent } from "../sections/types";
import { MARKETING_LINKS, pagePath } from "../site/pages";
import { ABOUT_PRICE_PROMISE } from "../site/price";
import { STORY_OPENING } from "./story";

/**
 * About page copy. The founder story, bios and thanks are the founders' own
 * words: change them only on the user's word.
 * The co-founder is named Tedder (she/her); Kal gets no pronoun.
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

  sections: [
    {
      id: "why",
      heading: "Why Caretook exists",
      paragraphs: [
        "When someone you love needs care, the details pile up fast: how they slept, what the doctor said, which reading looked off, who's taking them to Thursday's appointment. Most families keep track in group texts, paper notebooks, and memory, and something always gets lost.",
        "We wanted one place for all of it: a journal the whole family can read and write in, whoever's turn it is. Then the person who went to the appointment doesn't have to explain it to everyone else that night.",
      ],
    },
    {
      id: "what-we-believe",
      heading: "What we believe",
      paragraphs: [
        "The person being cared for comes first. It's their life and their information, so they should have a say in who sees it.",
        "Health information is private, and what your family records belongs to your family, not to us. We don't show ads, we don't sell your data, and no advertising or analytics tools can see it. You can delete your account or download your data yourself, any time, without asking us.",
        `Caregiving costs enough time, energy, and money. Caretook should be quick, calm, and free, and it should work in a waiting room with one bar of signal. ${ABOUT_PRICE_PROMISE}`,
      ],
    },
    {
      id: "who",
      heading: "Our story",
      paragraphs: [
        STORY_OPENING.en,
        "In early 2025, Tedder's father was diagnosed with stage IV lung cancer. Tedder and her brother cared for him around the clock until he died a few months later.",
        "Bo's father lived with multiple sclerosis for decades. In his last two years, Bo's mother handled most of the around-the-clock care. Bo supported them both, nearly full time: taking notes at appointments, keeping the details straight, being pushy with doctors when needed, and helping them move from Florida to North Carolina. His father died in hospice in the fall of 2026.",
        "The illnesses were different, but the work was the same. We tracked medications and treatments, and kept everyone on the same page. More often than not, we were choosing the least terrible option, with incomplete facts and conflicting advice.",
        "With help from Tedder's kid, we pieced together a timeline, printable medication sheets, and visit notes in Google Docs and Apple Notes. The privacy and security were questionable, but those pages were the most useful things we had. When we were too worn out to think straight, bringing those notes to an AI assistant helped us work through the next difficult decision.",
        "We came to it from different directions. Tedder brought clinical and disaster resilience training to the hard conversations and the crises. Bo brought twenty years of building software and a habit of turning a mess into a system. Together, we saw how those rough tools could become something better for families who don't have time to build their own.",
        "We cared for each other through the turmoil, and we're still caring for each other through the loss. Caretook is the tool we needed and were too tired to build. We're building it now so the next family doesn't have to start from scratch.",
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
    body: "Questions, ideas, or a story about caring for someone that we should hear? Write to us, or join the beta to try Caretook.",
    actions: [
      { label: "Contact us", href: pagePath("contact") },
      { label: "Join the beta", href: MARKETING_LINKS.waitlist },
      { label: layoutContent.header.demo, href: MARKETING_LINKS.demo },
    ],
  } satisfies CtaBandContent,
};

export type AboutContent = typeof content;

import type { FaqGroup, FaqItem, PageIntroContent, PageMeta } from "../sections/types";
import { foundersPath, pagePath } from "../site/pages";
import { PRICE_PROMISE } from "../site/price";

/**
 * FAQ copy. The words are the user's (2026-12-11; an event is an "appointment"
 * here, 2026-12-17): don't reword them. The page
 * and its `FAQPage` JSON-LD are both built from `groups`, so they always match.
 * Answers describe the launch version (docs/domain/marketing.md's Claims rule); anything that changes a
 * privacy promise also changes the privacy policy.
 */
export const content = {
  meta: {
    title: "FAQ",
    description:
      "Answers about Caretook, the free shared care journal: what it costs, who can see what, security, using it offline, leaving a care group and deleting your data.",
  } satisfies PageMeta,

  intro: {
    heading: "Questions and answers",
    lead: "The things families ask us most. If your question isn't here, write to us from the contact page.",
  } satisfies PageIntroContent,

  tools: {
    search: "Search questions and answers",
    help: "Can’t find your answer?",
    contact: "Contact us",
    /** The line under it, with its link to the help site. */
    howTo: "Want to see how something works?",
    helpSite: "Go to the help site",
    empty: "No matching questions.",
    clear: "Clear search",
    matches: "Matches",
  },
  groups: [
    {
      id: "getting-started",
      heading: "Getting started",
      items: [
        {
          question: "What does Caretook cost?",
          // The FAQ's own sentence (site/price.ts).
          answer: [PRICE_PROMISE],
          support: `If you'd like to help cover what Caretook costs to run, you can [support Caretook](${pagePath("support")}).`,
        },
        {
          question: "Why is Caretook free?",
          answer: [
            "We've both cared for family, and we know how much it already costs, on so many levels. We build Caretook ourselves and give our time: Bo has spent 20 years building software, and Tedder is a clinical social worker. Right now the two of us pay what it costs to run. We don't run ads or sell your information.",
            "We don't know yet what it would cost to support thousands of families. So we're letting families in a few at a time while we learn whether Caretook really helps. If it does, we plan to apply for grants so more families can use it.",
          ],
        },
        {
          question: "How do I get in?",
          answer: [
            "Caretook is invitation-only for now. We let families in only as fast as the two of us can support them. Ask to join: we review each request and email you an invitation when your family can start. If someone gave you an access code, or a family member invited you, you can start right away.",
          ],
        },
        {
          question: "What do you ask of families who join?",
          answer: [
            "We ask family caregivers to try Caretook in their daily routine and tell us what helped, what got in the way, and what was missing.",
          ],
        },
        {
          question: "Who is Caretook for?",
          answer: [
            "Families and friends looking after someone together: adult children caring for a parent, spouses, siblings, and anyone else helping out. It's built for the people doing the caring, not for clinics or agencies.",
          ],
        },
        {
          question: "Who's behind Caretook?",
          answer: [
            `Bo and Tedder, partners who built it after caring for their fathers. [Read why we built it](${foundersPath()}).`,
          ],
        },
        {
          question: "How is this different from a group text?",
          answer: [
            "A group text is good at getting news out and bad at finding it again. Caretook keeps medications, readings, symptoms, and appointment notes in order and searchable, so “when did that start?” is a search, not a scroll. A relative who joins later can read the whole record.",
          ],
        },
        {
          question: "Do I need to install an app?",
          answer: [
            "You don't have to. Talking to Jot and adding a lab report PDF work on any device. But if you're the one with the pill bottles, get the app for iPhone or Android: snap the label, and Jot fills it in.",
          ],
        },
        {
          question: "Can I keep track of more than one person?",
          answer: [
            "Yes. Each person gets their own care group, with its own members and its own privacy. You can create up to three, and join any others you're invited to.",
          ],
        },
        {
          question: "Does Caretook work for someone who doesn't use apps?",
          answer: [
            "Yes. Easy mode gives them a simpler screen with big buttons. For anyone who'd rather not use an app at all, print a care booklet to fill in by pen, with pages for doses, meals, symptoms, todos, and appointments.",
          ],
        },
      ],
    },
    {
      id: "sharing-and-roles",
      heading: "Sharing and roles",
      items: [
        {
          question: "Who can see what we write?",
          answer: [
            "Only the members of your care group. Each care group is its own private space, and nobody outside it can see its timeline, notes, or members.",
            "Caretook staff don't browse your care information. We look only when you ask for help that needs it, or to investigate a security problem or a bug that may have exposed or damaged your information. Our rules require us to record it and to tell your group's owners afterwards. Problem reports are different: when someone sends us one, we open it, and it may show care information. We record each time we open one, but we don't tell the group's owners.",
          ],
        },
        {
          question: "What's the difference between a viewer and a caretaker?",
          answer: [
            "Caretakers can add, edit, and delete entries and write notes. Viewers can follow the timeline, medications, and planner but can't change them, apart from ticking off a todo assigned to them, which suits a relative who wants to stay informed. A viewer can see the home address of the person being cared for, but not their phone, email, or insurance.",
            "Caretakers can also update the profile of the person being cared for, apart from the emergency contacts. Owners and admins manage the group: rename it, change roles, and remove members, and they manage the emergency contacts.",
          ],
        },
        {
          question: "Who decides who gets invited?",
          answer: [
            "The person being cared for comes first. We ask that you invite only the people they agree to share with. Owners and admins send the invitations and can remove someone at any time.",
          ],
        },
      ],
    },
    {
      id: "privacy-and-security",
      heading: "Privacy and security",
      items: [
        {
          question: "How is our information protected?",
          answer: [
            "Your information is encrypted when it travels between your phone and our servers, and encrypted where it's stored. Access is checked on our servers for every read and every change, so a person only ever gets what their role allows.",
            "Each phone keeps a copy of its care groups so the app works offline. Signing out removes that copy from the phone.",
          ],
        },
        {
          question: "Is Caretook covered by HIPAA?",
          answer: [
            `No. HIPAA applies to health care providers, insurers, and the companies that work for them. Caretook is a tool families use for themselves, so it falls outside it. Other privacy laws do apply to us, and our own commitments are in the [privacy policy](${pagePath("privacy")}) and the [consumer health data notice](${pagePath("health-data-privacy")}).`,
          ],
        },
        {
          question: "Do you sell our data or show ads?",
          answer: [
            "No. We never show ads, we never sell or rent your information, and no advertising or analytics tools can see your care data.",
          ],
        },
        {
          question: "Does Caretook use AI on our information?",
          answer: [
            "On your own device. When you snap a photo, your phone does the reading, not a company somewhere. We don't send your family's records to an AI company, and we never let anyone train AI on them. Connecting your own assistant is up to you.",
            `Our staff may use AI tools on a message or problem report you send us. Our [privacy policy](${pagePath("privacy")}#ai) says how.`,
          ],
        },
        {
          question: "Can I connect my own AI assistant like Claude or ChatGPT?",
          answer: [
            "Yes, if an owner of your care group has turned it on (it's off until they do). When you connect, what you can see in that group goes to the AI vendor you chose, under that vendor's terms. Members' and the care recipient's contact details aren't sent unless someone put them in a note, an appointment's place or other text, or they show in a picture. Photos and documents aren't sent unless an owner lets assistants see files. We keep no record of what the assistant read, only that you connected and when it was last used.",
            "You can disconnect in Settings, then Devices, and an owner can switch it off for the whole group.",
          ],
        },
      ],
    },
    {
      id: "using-caretook",
      heading: "Using Caretook",
      items: [
        {
          question: "Do I have to type everything in?",
          answer: [
            "No. Tell Jot what happened while you're still helping her back to her chair. Snap the pill bottle instead of copying the label. Hand it the lab report instead of retyping it. You look it over, tap Save, and get back to your day.",
          ],
        },
        {
          question: "Can it read my blood pressure cuff?",
          answer: [
            "You can just say it on any phone: “Blood pressure was 128 over 76.” On newer iPhones, you can also snap a photo of the cuff, the pulse oximeter, the thermometer, or the scale, and Jot fills in the numbers.",
          ],
        },
        {
          question: "What if Jot gets something wrong?",
          answer: [
            "You always have the last word. Jot shows you what it got, and you can fix anything with a tap. Nothing goes in the journal until you save it.",
          ],
        },
        {
          question: "Does it work offline?",
          answer: [
            "Yes. Once you've opened Caretook, you can keep reading the timeline and adding entries and notes with no signal. It works offline for up to 3 days at a time. Everything you add syncs to the rest of the family as soon as you're back online.",
          ],
        },
        {
          question: "Can two of us write the same note at once?",
          answer: [
            "Yes. Notes and appointments are written together: everyone sees each other's words appear, and nothing anyone types is lost, even if one of you was offline.",
          ],
        },
        {
          question: "Can our appointments show up in my own calendar?",
          answer: [
            "Yes. Each of you can turn on a private calendar feed, a standard iCal link that Apple Calendar, Google Calendar and Outlook can subscribe to. It shows the group's appointments, and todos with a due day. You can also get reminder emails before each appointment.",
          ],
        },
      ],
    },
    {
      id: "your-data",
      heading: "Your data",
      items: [
        {
          question: "Can we get our records out?",
          answer: [
            "Yes. You can export a care group's records as a JSON file, a standard format other programs can read, to keep or take elsewhere, at any time. Each of you can also get your own copy, with your account and everything you can see, from Download my data in Settings, as a JSON file too. Photos and documents are listed in them, not included.",
          ],
        },
        {
          question: "What happens to our records if Caretook closes?",
          answer: [
            "You can download your care group's records any time, so you never depend on us for a copy. If we ever had to close, we'd tell you as early as we could and give you a way to get a copy first. Photos and documents are listed in the download but not included, so keep your own copies of those.",
          ],
        },
        {
          question: "Can I leave a care group?",
          answer: [
            "Yes, whenever you like. The group disappears from your phone, and what you added stays in the timeline for the rest of the family.",
          ],
        },
        {
          question: "Can I delete my account and data?",
          answer: [
            "Yes, yourself, any time, without asking us. Any care group only you are in is deleted with it, and this can't be undone. In groups you share, what you added stays for the family, shown as added by “Former member.”",
          ],
        },
        {
          question: "What happens to our information if a care group is deleted?",
          answer: [
            "Everything in it is deleted with it: the timeline, notes, readings, and memberships. Members' phones remove their copy the next time they sync.",
          ],
        },
      ],
    },
  ] satisfies FaqGroup[],
};

/** Every question, in page order (for the JSON-LD and tests). */
export const faqItems: FaqItem[] = content.groups.flatMap((g) => g.items);

export type FaqContent = typeof content;

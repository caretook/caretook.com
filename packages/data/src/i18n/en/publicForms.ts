import { defineNamespace } from "../namespace";

// The public site's forms (the waitlist and contact), in the page's language:
// what they say when a send fails, and their own few words. Their labels and
// thank-you text are in the pages' content modules (`routes/marketing/*/content.ts`).
export const publicForms = defineNamespace("publicForms", {
  // The line above the form after a failed send.
  failure: {
    invalid: "Check the highlighted fields and try again.",
    tooMany: "That's a lot of tries in a row. Wait a minute, then send it again.",
    offline: "Couldn't reach Caretook. Check your connection and try again.",
    failed: "Something went wrong on our side. Try again in a moment.",
  },
  // The spam trap's label: off screen and hidden from assistive tech, for bots that fill every field.
  honeypot: "Leave this empty",
  // The contact form's name for screen readers.
  contactLabel: "Contact the Caretook team",
  // The contact form's topics. The team's email names them in English (`CONTACT_TOPIC_LABELS`, the same words).
  topic: {
    question: "A question",
    help: "Help with Caretook",
    privacy: "Privacy or my data",
    other: "Something else",
  },
  // Who someone cares for, as the waitlist form offers it. Staff pages read `CARING_FOR_LABELS` (the same words).
  caringFor: {
    parent: "A parent",
    spouse: "A spouse or partner",
    child: "A child",
    sibling: "A sibling",
    friend: "A friend or neighbor",
    other: "Someone else",
  },
});

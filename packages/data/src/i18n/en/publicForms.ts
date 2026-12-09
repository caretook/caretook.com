import { defineNamespace } from "../namespace";

// The public site's forms (the waitlist and contact): what they say when a send fails, in the page's language.
// Their labels and thank-you text are in the page content modules (`routes/marketing/*/content.ts`).
export const publicForms = defineNamespace("publicForms", {
  // The line above the form after a failed send.
  invalid: "Check the highlighted fields and try again.",
  tooMany: "That's a lot of tries in a row. Wait a minute, then send it again.",
  offline: "Couldn't reach Caretook. Check your connection and try again.",
  failed: "Something went wrong on our side. Try again in a moment.",
  // The spam trap's label: out of sight, for what fills every field.
  honeypot: "Leave this empty",
  contactLabel: "Contact the Caretook team",
});

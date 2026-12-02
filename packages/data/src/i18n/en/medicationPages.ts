import { defineNamespace } from "../namespace";

// The medications pages.
export const medicationPages = defineNamespace("medicationPages", {
  // A medication's delete, on Recent actions and its toast with Undo.
  deleted: "Deleted: {{name}}",
  // A medication's delete confirm: what it takes, and what to do instead.
  deleteWarning: {
    current:
      "Only for a medication added by mistake: it comes off the medication list and Today for everyone. If it's over, mark it completed or discontinue it instead.",
    stopped: "Only for a medication added by mistake: it comes off the medication list for everyone.",
    erased: "Its history's wording is erased for everyone.",
    details:
      "Every change on the timeline loses what it said; its doses stay. Undo brings it all back, but only on this device, and only until the app reloads.",
  },
});

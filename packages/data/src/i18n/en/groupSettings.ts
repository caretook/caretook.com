import { defineNamespace } from "../namespace";

// A group's settings pages.
export const groupSettings = defineNamespace("groupSettings", {
  calendar: {
    // Beside `settings.saved.pendingPage` once a change is kept: the same promise, in other words.
    offline:
      "Needs a connection to load these settings. A change you make offline waits here until the page loads again with you online and signed in.",
  },
});

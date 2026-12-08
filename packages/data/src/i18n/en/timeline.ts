import { defineNamespace } from "../namespace";

// The timeline page.
export const timeline = defineNamespace("timeline", {
  // The Today card's role lines: the next event you hold a role on, and per role the events this week still needing someone.
  today: {
    yourNext: "Your next: {{role}} · {{title}} · {{when}}",
    yourNextAll: "See everything you're on in Planner",
    need_one: "{{count}} event needs a {{roleLower}}",
    need_other: "{{count}} events need a {{roleLower}}",
    needAll: "See events that need someone in Planner",
  },
});

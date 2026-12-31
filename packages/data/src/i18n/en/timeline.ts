import { defineNamespace } from "../namespace";

// The timeline page.
export const timeline = defineNamespace("timeline", {
  title: "Timeline",
  back: { today: "Back to today", anotherDay: "Go to another day" },
  // A day's heading: the care period's Change button, and the summary line's button name.
  day: {
    changePeriod: "Change care period",
    summary: "Day summary: {{summary}}",
  },
  // The line under a day's heading (`daySummary`). A reading's pieces are whole keys with the parts inside.
  summary: {
    week: { up: "higher than last week", down: "lower than last week" },
    unusual: { up: "unusually high", down: "unusually low" },
    lines: {
      vitals: "Vitals",
      symptoms: "Symptoms",
      nutrition: "Food and drink",
      nutritionToday: "Food and drink so far",
      events: "Events",
      loggedBy: "Logged by",
    },
    times: "{{vital}} ×{{count}}",
    withValue: "{{head}} {{value}}",
    withType: "{{head}} type {{type}}",
    newSymptom: "{{what}} (new)",
  },
  newer: { loading: "Loading newer…", show: "Show newer entries" },
  // A round of doses logged together, one row.
  pass: {
    hide: "Hide medications",
    show_one: "Show medication",
    show_other: "Show medications",
    edit: "Edit {{name}} log at {{time}}",
    editUnnamed: "Edit medications log at {{time}}",
    actions: "Actions for {{name}} log at {{time}}",
    actionsUnnamed: "Actions for medications log at {{time}}",
    // The round's name, for its tag picker's title.
    label: "{{name}} log at {{time}}",
    labelUnnamed: "Medications log at {{time}}",
    deleted: "{{name}} log deleted",
    deletedUnnamed: "Medication log deleted",
  },
  empty: { today: "Nothing logged today yet.", add: "Add an entry" },
  symptomsShowAll: "Show all symptoms",
  // A live document with no title of its own, in the live dot's and the banner's words.
  liveEntry: "Entry",
  // The Today card's role lines: the next event you hold a role on, and one line naming every role events this week still need someone in ({{role}} is the list) and how many events.
  today: {
    yourNext: "Your next: {{role}} · {{title}} · {{when}}",
    // On it with no role.
    yourNextNoRole: "Your next: {{title}} · {{when}}",
    yourNextAll: "See everything you're on in Planner",
    need_one: "{{role}} needed · {{count}} event",
    need_other: "{{role}} needed · {{count}} events",
    needSomeone_one: "Someone needed · {{count}} event",
    needSomeone_other: "Someone needed · {{count}} events",
    needAll: "See events that need someone in Planner",
  },
});

import { defineNamespace } from "../namespace";

// The timeline page.
export const timeline = defineNamespace("timeline", {
  title: "Timeline",
  back: { today: "Back to today", anotherDay: "Go to another day" },
  // A day's heading: its copy-link button, the care period's Change button, and the summary line's button name.
  day: {
    copyLink: "Copy link to {{day}}",
    changePeriod: "Change care period",
    summary: "Day summary: {{summary}}",
  },
  // The line under a day's heading (`daySummary`). A reading's pieces are whole keys with the parts inside.
  summary: {
    week: { up: "higher than last week", down: "lower than last week" },
    unusual: { up: "unusually high", down: "unusually low" },
    lines: { vitals: "Vitals", symptoms: "Symptoms", events: "Events", loggedBy: "Logged by" },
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
  // The Today card's role lines: the next event you hold a role on, and per role the events this week still needing someone.
  today: {
    yourNext: "Your next: {{role}} · {{title}} · {{when}}",
    yourNextAll: "See everything you're on in Planner",
    need_one: "{{role}} needed · {{count}} event",
    need_other: "{{role}} needed · {{count}} events",
    needAll: "See events that need someone in Planner",
  },
});

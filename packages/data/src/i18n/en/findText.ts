import { defineNamespace } from "../namespace";

// What allergy matches, search counts, medication counts and the repeat field say.
export const findText = defineNamespace("findText", {
  allergy: {
    // One matched allergy, as the warning lists it.
    match: {
      mild: "{{substance}} (mild)",
      moderate: "{{substance}} (moderate)",
      severe: "{{substance}} (severe)",
      unknown: "{{substance}}",
    },
    warning_one: "Matches an allergy on file: {{list}}",
    warning_other: "Matches allergies on file: {{list}}",
  },
  search: {
    none: "No matches for “{{q}}”",
    noneTagged: "No matches for “{{q}}” tagged “{{tag}}”",
    nothingTagged: "Nothing is tagged “{{tag}}”",
  },
  strip: {
    next: "Next",
    due: "Due",
    overdue: "Overdue",
    tomorrow: "tomorrow {{time}}",
    meds_one: "{{count}} med",
    meds_other: "{{count}} meds",
    left_one: "{{count}} med left",
    left_other: "{{count}} meds left",
    more: "+{{count}} more",
    line: "{{lead}}: {{title}} · {{rest}}",
  },
  repeat: {
    date: "On the {{day}}",
    dateSkips: "On the {{day}} (skips shorter months)",
    weekday: {
      "1": "On the 1st {{weekday}}",
      "2": "On the 2nd {{weekday}}",
      "3": "On the 3rd {{weekday}}",
      "4": "On the 4th {{weekday}}",
      "5": "On the 5th {{weekday}}",
      last: "On the last {{weekday}}",
    },
    lastDay: "On the last day",
    afterVisits: "After a number of visits",
    afterTimes: "After a number of times",
    countVisits: "Number of visits",
    countTimes: "Number of times",
    visitAt: "{{day}}, {{time}}",
  },
});

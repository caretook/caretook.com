import { defineNamespace } from "../namespace";

// What visit prep says: the lines of its section in an event's notes.
export const visitText = defineNamespace("visitText", {
  heading: "Since your last visit",
  title: "Since your last visit · {{from}} – {{to}}",
  titleUpdated: "Since your last visit · {{from}} – {{to}} (updated {{updated}})",
  nothing: "Nothing was logged in this time.",
  section: {
    changes: "Medication changes",
    medications: "Current medications",
    missed: "Doses not recorded",
    vitals: "Vitals",
    labs: "Lab results",
    symptoms: "Symptoms",
    events: "Events",
    stays: "Hospital and other stays",
  },
  vital: {
    unmeasured_one: "{{vital}}: {{count}} reading",
    unmeasured_other: "{{vital}}: {{count}} readings",
    measured_one: "{{vital}}: {{count}} reading, {{range}}, average {{average}}",
    measured_other: "{{vital}}: {{count}} readings, {{range}}, average {{average}}",
    up_one: "{{vital}}: {{count}} reading, {{range}}, average {{average}}, up from {{was}}",
    up_other: "{{vital}}: {{count}} readings, {{range}}, average {{average}}, up from {{was}}",
    down_one: "{{vital}}: {{count}} reading, {{range}}, average {{average}}, down from {{was}}",
    down_other: "{{vital}}: {{count}} readings, {{range}}, average {{average}}, down from {{was}}",
    steady_one:
      "{{vital}}: {{count}} reading, {{range}}, average {{average}}, about the same as before ({{was}})",
    steady_other:
      "{{vital}}: {{count}} readings, {{range}}, average {{average}}, about the same as before ({{was}})",
  },
  bowel: {
    untyped_one: "{{vital}}: once",
    untyped_other: "{{vital}}: {{count}} times",
    type_one: "{{vital}}: once, type {{low}}",
    type_other: "{{vital}}: {{count}} times, type {{low}}",
    types_one: "{{vital}}: once, types {{low}}–{{high}}",
    types_other: "{{vital}}: {{count}} times, types {{low}}–{{high}}",
  },
  lab: {
    latest: "{{result}} ({{date}})",
    latestBefore: "{{result}} ({{date}}). Before: {{before}} ({{beforeDate}})",
  },
  symptom: {
    seen_one: "{{name}}: once",
    seen_other: "{{name}}: {{count}} times",
    worst_one: "{{name}}: once, worst {{worst}}/10",
    worst_other: "{{name}}: {{count}} times, worst {{worst}}/10",
    new_one: "{{name}}: once, new",
    new_other: "{{name}}: {{count}} times, new",
    newWorst_one: "{{name}}: once, worst {{worst}}/10, new",
    newWorst_other: "{{name}}: {{count}} times, worst {{worst}}/10, new",
  },
  change: {
    of: "{{medication}}: {{change}} ({{date}})",
    ofUnknown: "A medication: {{change}} ({{date}})",
    removed: "Removed medication changed ({{date}})",
    passMoved: "{{move}} ({{date}})",
  },
  missed: {
    line: "{{medication}}: {{counts}} (of {{slots}})",
    missed_one: "{{count}} not recorded",
    missed_other: "{{count}} not recorded",
    skipped_one: "{{count}} skipped",
    skipped_other: "{{count}} skipped",
    refused_one: "{{count}} refused",
    refused_other: "{{count}} refused",
  },
  event: {
    titled: "{{date}}: {{title}}",
    untitled: "{{date}}: Event",
  },
  stay: {
    ended: "{{stay}}: {{from}} – {{to}}",
    open: "{{stay}}: {{from}} – now",
  },
});

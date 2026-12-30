import { defineNamespace } from "../namespace";

// What vitals and quick entry's preview say.
export const vitalText = defineNamespace("vitalText", {
  reading: {
    measured: "{{vital}} {{value}}",
    bristol: "{{vital}} type {{type}}",
    notMeasured: "{{vital}} (not measured)",
  },
  lab: {
    low: "Low",
    high: "High",
    abnormal: "Abnormal",
    range: "Normal range {{low}} to {{high}}",
    rangeFrom: "Normal range {{low}} or more",
    rangeUpTo: "Normal range up to {{high}}",
    rangeWords: "Normal range {{range}}",
    savedAs: "As {{name}}",
    more: "+{{count}} more",
  },
  when: {
    now: "Now",
    allDay: "{{day}} · All day",
    at: "{{day}} {{time}}",
    dueRepeats: "{{due}} · {{repeats}}",
  },
  preview: {
    medication: "Medication",
    medications: "Medications",
    pass: "{{pass}} medications",
    givenAll: "Given all",
    givenAllOf_one: "Given all · {{count}} medication",
    givenAllOf_other: "Given all · {{count}} medications",
    with: "with {{names}}",
  },
});

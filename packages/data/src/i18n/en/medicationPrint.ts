import { defineNamespace } from "../namespace";

// A medication's page and the printed medication sheets.
export const medicationPrint = defineNamespace("medicationPrint", {
  // A medication's page.
  page: {
    // A save the screen has no action for (an old tab posting something else).
    nothingToDo: "Nothing to do",
    backToList: "Back to medications",
    deleted: "This medication was deleted.",
    // The button in an empty section; `providers.add` and `refills.add` are its full name.
    add: "Add",
    ingredients: { title: "Ingredients", showAll: "Show all {{count}}" },
    details: {
      title: "Details",
      type: "Type",
      typeNotSet: "not set",
      schedule: "Schedule",
      dose: "Dose",
      directions: "Directions",
      for: "For",
      reason: "Reason",
      started: "Started",
    },
    providers: {
      title: "Prescriber and pharmacy",
      none: "No prescriber or pharmacy yet.",
      add: "Add a prescriber or pharmacy",
      prescriber: "Prescriber",
      pharmacy: "Pharmacy",
    },
    refills: {
      title: "Refills",
      none: "No refill details yet.",
      add: "Add refill details",
      lastFilled: "Last filled",
      quantity: "Quantity",
      refillsLeft: "Refills left",
      rxNumber: "Rx number",
    },
    notes: {
      title: "Notes",
      canWrite: "Shared with the care group: how to give it, what to watch for, refill tips.",
      readOnly: "Shared with the care group. You can view these notes.",
      label: "Notes on {{title}}",
    },
    history: {
      title: "History",
      none: "No doses or changes yet.",
      former: "Former member",
      // A day and a time.
      when: "{{day}}, {{time}}",
    },
  },
  // The printed sheets' own header, and what a missing value says.
  sheet: {
    name: "Name",
    dateOfBirth: "Date of birth",
    careGroup: "Care group",
    printed: "Printed",
    notRecorded: "Not recorded",
    typeNotSet: "Type not set",
    // A recipient's name with the name they go by.
    preferred: "{{name}} ({{preferred}})",
    // The reason a medication stopped, then the note written with it.
    stopWhy: "{{reason}}: {{note}}",
  },
  // The medication list.
  list: {
    title: "Medication list",
    // Over a next sheet, and over a kind of medication that goes on there.
    continued: "{{title}}, continued",
    back: "Medications",
    current: {
      title: "Current medications",
      none: "No current medications.",
      medication: "Medication",
      how: "How it's taken",
      for: "For",
      prescriber: "Prescriber",
      started: "Started",
    },
    stopped: {
      title_one: "Stopped in the last day",
      title_other: "Stopped in the last {{count}} days",
      none_one: "None stopped in the last day.",
      none_other: "None stopped in the last {{count}} days.",
      medication: "Medication",
      stopped: "Stopped",
      // A status and the day it began: "Completed Nov 4, 2026".
      when: "{{status}} {{date}}",
      why: "Why",
    },
    contacts: {
      title: "Prescribers and pharmacies",
      none: "No prescriber or pharmacy recorded.",
      name: "Name",
      role: "Role",
      phone: "Phone",
      prescriber: "Prescriber",
      pharmacy: "Pharmacy",
      both: "Prescriber and pharmacy",
    },
  },
  // The weekly chart.
  week: {
    title: "Medication chart",
    back: "Medications",
    // After the title, in lighter type.
    of: "· {{week}}",
    none: "No current medications.",
    medication: "Medication",
    everyFewHours: "Every few hours",
    asNeeded: "As needed · write the time",
    time: "Time",
    legend: "For each dose, circle or tick one:",
    legendEnd: "then write your initials.",
    // The letters in each dose's boxes: the legend and the caption name them too.
    marks: { given: "G", skipped: "S", refused: "R" },
    caption: "G given, S skipped, R refused. Printed {{date}}.",
    // A pass and its time.
    pass: "{{name}} · {{time}}",
    limit: {
      max: "Up to {{max}} in 24 hours",
      gap_one: "At least {{count}} hour apart",
      gap_other: "At least {{count}} hours apart",
      maxGap_one: "Up to {{max}} in 24 hours, at least {{count}} hour apart",
      maxGap_other: "Up to {{max}} in 24 hours, at least {{count}} hours apart",
    },
    // A week's range, by the parts it is made of: the months, days and years.
    range: {
      sameMonth: "{{month}} {{startDay}} – {{endDay}}, {{year}}",
      sameYear: "{{startMonthDay}} – {{endMonthDay}}, {{year}}",
      otherYear: "{{startMonthDay}}, {{startYear}} – {{endMonthDay}}, {{endYear}}",
    },
    picker: {
      label: "Week",
      previous: "Previous week",
      thisWeek: "This week",
      next: "Next week",
      startsOn: "Starts on",
    },
  },
  controls: {
    print: "Print",
    // The phone's print dialog didn't open.
    failed: "Couldn't open printing. Try again, or print from a web browser at caretook.com.",
    booklet: "Care booklet",
    // A page header's Print menu: the care booklet with this page's sheets ticked.
    pageSheets: "This page's care booklet sheets",
    // A page header's Print menu, one booklet sheet each.
    sheets: {
      front: "Profile",
      routine: "Daily routine",
      emergency: "Emergency sheet",
      contacts: "Care team contacts",
    },
  },
});

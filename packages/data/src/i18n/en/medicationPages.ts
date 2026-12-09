import { defineNamespace } from "../namespace";

// The medications pages.
export const medicationPages = defineNamespace("medicationPages", {
  title: "Medications",
  // A save the screen has no action for (an old tab posting something else).
  nothingToDo: "Nothing to do",
  add: "Add",
  tabs: { label: "Medications tabs", schedule: "Schedule", list: "Medications", passes: "Med times" },
  // The header's Add menu.
  menu: { medication: "Medication", pass: "Med time" },
  print: {
    label: "Print",
    list: { label: "Medication list", description: "Every medication, and who to call" },
    week: { label: "Weekly chart", description: "A box to tick for each dose" },
  },
  // Logging an as-needed dose.
  log: {
    button: "Log",
    doseOf: "Log a dose of {{medication}}",
    anyway: "Log anyway",
    anywayTitle: "Log {{medication}} anyway?",
  },
  list: {
    search: "Search medications",
    filter: "Filter medications",
    status: "Status",
    all: "All",
    type: "Type",
    allTypes: "All types",
    tag: "Tag",
    allTags: "All tags",
    count_one: "{{count}} medication",
    count_other: "{{count}} medications",
    none: "No medications yet.",
    // `what` is the filtered kind of medication ("current prescription medications").
    noMatch: "No {{what}} match “{{text}}”.",
    noneShown: "No {{what}}.",
    what: {
      plain: "medications",
      status: "{{status}} medications",
      type: "{{type}} medications",
      both: "{{status}} {{type}} medications",
    },
    statusAdjective: { current: "current", completed: "completed", discontinued: "discontinued" },
    typeAdjective: {
      prescription: "prescription",
      otc: "over the counter",
      supplement: "supplement",
      other: "other",
    },
    heading: {
      all: "All medications",
      current: "Current medications",
      completed: "Completed medications",
      discontinued: "Discontinued medications",
    },
    current: "Current medications",
    stopped: "Completed and discontinued",
    stoppedList: "Completed and discontinued medications",
    // Read out before a row's reason.
    reason: "Reason:",
  },
  edit: "Edit {{medication}}",
  new: "Add a medication",
  passes: {
    title: "Med times",
    description: {
      base: "When medications are given.",
      zone: "When medications are given. {{note}}.",
      viewBase: "When medications are given. You can view the med times.",
      viewZone: "When medications are given. {{note}}. You can view the med times.",
    },
    edit: "Edit {{name}}",
    new: "Add a med time",
    none: "No med times yet.",
    noMedications: "No medications yet",
    inPass: "Medications in {{pass}}",
    actions: "Actions for {{pass}}",
    name: "Name",
    nameHint: "e.g. Noon",
    add: "Add med time",
    when: "When",
    clock: "At a time",
    time: "Time",
    changes: "Every medication in {{pass}} changes with it.",
  },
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

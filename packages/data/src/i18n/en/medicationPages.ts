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
    list: { label: "Medication list", description: "Every medication, and who to call" },
    week: { label: "Weekly chart", description: "A box to tick for each dose" },
  },
  // Logging an as-needed dose.
  log: {
    button: "Log",
    doseOf: "Log a dose of {{medication}}",
    anyway: "Log anyway",
    anywayTitle: "Log {{medication}} anyway?",
    // From a scanned label of a medicine the group has.
    aDose: "Log a dose",
    loggedAt: "{{medication}} logged at {{time}}",
    noLimits: "No limits set, so Caretook can't warn about a dose too soon.",
  },
  list: {
    search: "Search medications",
    placeholder: "Search medications",
    filter: "Filter medications",
    status: "Status",
    type: "Type",
    tag: "Tag",
    count_one: "{{count}} medication",
    count_other: "{{count}} medications",
    none: "No medications yet.",
    // `what` is the filtered kind of medication, by status then type ("current prescription medications").
    noMatch: "No {{what}} match “{{text}}”.",
    noneShown: "No {{what}}.",
    what: {
      all: {
        all: "medications",
        prescription: "prescription medications",
        otc: "over the counter medications",
        supplement: "supplement medications",
        other: "other medications",
      },
      current: {
        all: "current medications",
        prescription: "current prescription medications",
        otc: "current over the counter medications",
        supplement: "current supplement medications",
        other: "current other medications",
      },
      completed: {
        all: "completed medications",
        prescription: "completed prescription medications",
        otc: "completed over the counter medications",
        supplement: "completed supplement medications",
        other: "completed other medications",
      },
      discontinued: {
        all: "discontinued medications",
        prescription: "discontinued prescription medications",
        otc: "discontinued over the counter medications",
        supplement: "discontinued supplement medications",
        other: "discontinued other medications",
      },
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
    // A row's reason as typed, after a label that says what it is: "For: Blood pressure". The colon lets
    // it keep its capital; lower-casing it would spoil names (Parkinson's).
    reason: "For: {{reason}}",
  },
  edit: "Edit {{medication}}",
  new: "Add a medication",
  passes: {
    title: "Med times",
    description: {
      base: "When groups of medications are given.",
      zone: "When groups of medications are given. {{note}}.",
      viewBase: "When groups of medications are given. You can view the med times.",
      viewZone: "When groups of medications are given. {{note}}. You can view the med times.",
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
    medications: "Medications",
    addMedication: "Add a medication to {{pass}}",
    chooseMedication: "Choose a medication",
    noOtherMedications: "No other medications at set times",
    removed: "Removed from {{pass}}: {{name}}",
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

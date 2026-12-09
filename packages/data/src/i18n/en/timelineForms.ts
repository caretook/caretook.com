import { defineNamespace } from "../namespace";

// The timeline's forms and sheets: the symptom, vitals and dose forms, the pass sheet and the quick add menu.
export const timelineForms = defineNamespace("timelineForms", {
  fields: {
    medication: "Medication",
    status: "Status",
    amount: "Amount",
    when: "When",
    note: "Note",
    notes: "Notes",
    type: "Type",
    doseEach: "Dose each time",
    doseEachHint: "e.g. 2 tablets",
    symptom: "Symptom",
    symptomHint: "e.g. Knee pain",
    severity: "Severity",
    notRated: "Not rated",
    severityOf: "{{n}} / {{max}}",
    whatsWrong: "What's wrong?",
    whatsWrongHint: "e.g. Sore knee",
  },
  actions: {
    saveChanges: "Save changes",
    addToTimeline: "Add to timeline",
    logDose: "Log dose",
    logAnyway: "Log anyway",
  },
  // The sheets' titles.
  titles: {
    add: "Add to the timeline",
    addReading: "Add a reading",
    editSymptom: "Edit symptom",
    editVital: "Edit vitals",
    editDose: "Edit dose",
    logDose: "Log a dose",
    editPass: "Edit {{name}} log",
    editPassUnnamed: "Edit medication log",
  },
  kind: { legend: "What happened?" },
  dose: {
    newMedication: "+ New medication",
    warning: "{{warnings}} Log it anyway?",
    roundOption: "{{name}} · {{medications}}",
    none: "There are no current medications yet. Add one as you log its dose.",
    noneToAdd: "There are no current medications yet.",
    emptyRound: "That Med time has no current medications to give.",
    added: { details: "Add details" },
  },
  // Easy mode's feelings scale.
  feeling: {
    help: "0 is fine, {{max}} is the worst.",
    option: "{{n}}, {{words}}",
    words: {
      fine: "feels fine",
      littleUnwell: "a little unwell",
      unwell: "unwell",
      veryUnwell: "very unwell",
      awful: "feels awful",
    },
  },
  gate: {
    question: "The group already has a similar symptom. Use it, or add “{{name}}” as new?",
    use: "Use {{name}}",
    addNew: "Add new",
  },
  vital: {
    unusual: "That's unusual. Double-check it before saving.",
    notNoted: "Not noted",
    choose: "Choose…",
    bristol: "Type {{n}}: {{text}}",
    remove: "Remove",
    removeVital: "Remove {{vital}}",
    addReading: "+ Add a reading",
    menu: "Vital type",
  },
  quickAdd: { to: "Add to {{day}}" },
  pass: {
    checkDoses: "Check the doses marked above.",
    addLabel: "Add a medication",
    add: "Add",
    delete: "Delete this log",
    gone: "That log is gone. It may have been deleted.",
  },
  // What each field of a save's refusal says, in plain words.
  issues: {
    symptomName: "Name the symptom.",
    occurredAt: "Enter a date and time.",
    readings: "Add at least one reading, each type once.",
    range: { plain: "{{min}} to {{max}}", unit: "{{min}} to {{max}} {{unit}}" },
    enter: {
      number: "Enter a number from {{range}}.",
      whole: "Enter a whole number from {{range}}.",
      optionalNumber: "Leave it blank or enter a number from {{range}}.",
      optionalWhole: "Leave it blank or enter a whole number from {{range}}.",
    },
  },
});

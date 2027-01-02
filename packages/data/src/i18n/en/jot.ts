import { defineNamespace } from "../namespace";

// Jot (quick entry) and its help pages.
export const jot = defineNamespace("jot", {
  /** A saved line that only repeated what was already there: nothing new was written. */
  alreadyLogged: "Already logged.",
  /** The device itself couldn't write it: the line stays as typed. */
  notSaved: "Couldn't save that. Try again.",
  /** In a language its parser doesn't read, the box saves what's typed as one note, as is. */
  plainBox: {
    placeholder: "Write a note",
    help: "What you write is saved as a note, just as you wrote it.",
    /** Where the box has its own microphone. */
    helpSpoken: "What you write or say is saved as a note.",
  },
  /** The box: the field, its buttons and what screen readers hear. */
  box: {
    placeholder: "Jot down what happened…",
    label: "What happened?",
    /** The box itself didn't load; what was typed is still in its field. */
    failed: "Jot couldn't load. Check your connection and try again.",
    dictationHint: "Tap the microphone on your keyboard to say it instead of typing.",
    scan: "Scan a label, a list or a report",
    pdf: "Choose PDF",
    // Where a file is kept, not only read.
    file: "PDF or photo",
    scanPlaceholder: "Type, paste, or scan…",
    pastePlaceholder: "Type or paste…",
    rules:
      "Commas separate logs, and a line with none splits where each log begins: a line with words of its own stays one note. Start a part with “n:” for a note or “e:” for an event. Examples: {{examples}}.",
    toSave: "To save",
    clear: "Clear",
    go: "Go",
    saveAll_one: "Save all {{count}}",
    saveAll_two: "Save both",
    saveAll_other: "Save all {{count}}",
  },
  /** The box's own microphone (the phone apps), and what it asks about a line it heard. */
  heard: {
    speak: "Speak to Jot",
    stop: "Stop listening",
    starting: "Getting ready to listen…",
    listening: "Listening…",
    writing: "Writing it down…",
    didYouSay: "Did you say {{name}}?",
    didYouSayOneOf: "Heard “{{heard}}”. Did you say one of these?",
    yes: "Yes, {{name}}",
    keep: "Keep “{{heard}}”",
    notOurs: "Heard “{{heard}}”, which isn't one of this group's medicines.",
    whichMedicine: "Which medicine?",
    cutOff: "The end may have been cut off.",
    loud: "It's loud here: check the words.",
    denied: "Caretook can't use the microphone.",
    settings: "Open Settings",
    failed: "Couldn't listen. Try again.",
    /** The phone is still fetching its speech files for the app's language, or can't: it may be offline. */
    unready: "Your phone isn't ready to listen yet. Check your connection and try again in a minute.",
  },
  /** What a reader's line says instead of cards. */
  reader: {
    refusal: "You can view this care group, so nothing you type here is saved.",
  },
  /** A line that is a command: where Go takes you. */
  command: {
    goTo: "Go to",
    goToTarget: "Go to {{target}}",
    inNewTab: "In a new tab",
    ahead: "The timeline ends today.",
    pages: {
      timeline: "Timeline",
      todos: "To-dos",
      planner: "Planner",
      medications: "Medications",
      medicationSchedule: "Medication schedule",
      providers: "Contacts",
      carePeriods: "Care periods",
      profile: "Profile",
      allergies: "Allergies",
      settings: "Your settings",
      members: "Members",
      tags: "Tags",
      search: "Search",
      cheatSheet: "Cheat sheet",
      words: "Words",
    },
  },
  help: {
    link: "What can I say?",
    tips: "Quick tips",
    titleButton: "Jot: Quick tips",
  },
  suggest: {
    label: "Suggestions",
    labelDue: "Suggestions, a med time is due",
    due: "Due now",
    usual: "Usual around now",
    recent: "Your recent lines",
  },
  completions: {
    label: "Matching names",
  },
  tips: {
    caption: "Why don’t you try",
    hide: "Hide these tips for good",
  },
  /** A card: one part of the line, as it will be saved. */
  card: {
    add: "Add {{label}}: {{title}}",
    addAll_one: "Add all {{count}}, with {{label}}: {{title}}",
    addAll_two: "Add both, with {{label}}: {{title}}",
    addAll_other: "Add all {{count}}, with {{label}}: {{title}}",
    otherWays: 'Other ways to save "{{text}}"',
    edit: 'Edit "{{text}}"',
    instead: "{{title}} instead",
    makeIt: {
      vital: "Make it a vital",
      nutrition: "Make it food or drink",
      symptom: "Make it a symptom",
      dose: "Make it a dose",
      note: "Make it a note",
      event: "Make it an event",
      todo: "Make it a todo",
      labResults: "Make it lab results",
      medication: "Make it a new medication",
      provider: "Make it a new contact",
    },
    you: "You",
    cantSaveYet: "can't be saved yet",
    announce_one: "{{count}} card: {{cards}}",
    announce_other: "{{count}} cards: {{cards}}",
    oneNewItem: "Add one new medication or contact at a time: remove this one, or save it after.",
    repeats: "{{name}} is already on this line. Save gives it once.",
    repeatsUnnamed: "This med time is already on this line. Save gives it once.",
    gives: "{{name}} on this line already gives this. Saving both logs it twice.",
    givesUnnamed: "A med time on this line already gives this. Saving both logs it twice.",
    opensAdd: {
      medication: "Opens Add a medication to finish",
      provider: "Opens Add a contact to finish",
    },
    opensToFinish: "Opens to finish",
    savesAs: "Saves as {{name}}",
    otherNames: "Other names for “{{name}}”",
    useName: "Use {{name}}",
    addAsNew: "Add “{{name}}” as new",
  },
  /** What a saved line says in its Undo. */
  saved: {
    entries_one: "Saved {{count}} entry",
    entries_other: "Saved {{count}} entries",
    todos_one: "Saved {{count}} todo",
    todos_other: "Saved {{count}} todos",
    both: {
      oneOne: "Saved {{entries}} entry and {{todos}} todo",
      oneMany: "Saved {{entries}} entry and {{todos}} todos",
      manyOne: "Saved {{entries}} entries and {{todos}} todo",
      manyMany: "Saved {{entries}} entries and {{todos}} todos",
    },
  },
  /** Easy mode's tiles, about the recipient: by their pronoun, else their name. */
  tiles: {
    feel: {
      name: "How {{name}} feels",
      she: "How she feels",
      he: "How he feels",
      they: "How they feel",
    },
    medicines: {
      name: "{{name}}'s medicines",
      she: "Her medicines",
      he: "His medicines",
      they: "Their medicines",
    },
    note: {
      name: "A note about {{name}}'s day",
      she: "A note about her day",
      he: "A note about his day",
      they: "A note about their day",
    },
  },
});

import { defineNamespace } from "../namespace";

// Jot (quick entry) and its help pages.
export const jot = defineNamespace("jot", {
  /** A saved line that only repeated what was already there: nothing new was written. */
  alreadyLogged: "Already logged.",
  /** In a language its parser doesn't read, the box saves what's typed as one note, as is. */
  plainBox: {
    placeholder: "Write a note",
    help: "What you write is saved as a note, just as you wrote it.",
  },
  /** The box: the field, its buttons and what screen readers hear. */
  box: {
    placeholder: "Jot down what happened…",
    label: "What happened?",
    dictationHint: "Tap the microphone on your keyboard to say it instead of typing.",
    rules:
      "Commas separate logs, and a line with none splits where each log begins: a line with words of its own stays one note. Start a part with “n:” for a note or “e:” for an event. Examples: {{examples}}.",
    tryCaption: "Tap one to try it:",
    toSave: "To save",
    clear: "Clear",
    go: "Go",
    saveAll_one: "Save all {{count}}",
    saveAll_other: "Save all {{count}}",
  },
  /** Try Jot: the page's heading and the line about what Jot does. */
  tryJot: {
    title: "Jot it down",
    intro: "Say what happened in your own words. Jot sorts it out and shows you before anything is saved.",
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
      providers: "Providers",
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
    shorthand:
      "{{note}} for a note, {{event}} for an event. Commas, “and”, “&” and “+” log several at once when each part is its own log; a line with none splits too, where each log begins.",
  },
  /** A card: one part of the line, as it will be saved. */
  card: {
    add: "Add {{label}}: {{title}}",
    addAll_one: "Add all {{count}}, with {{label}}: {{title}}",
    addAll_other: "Add all {{count}}, with {{label}}: {{title}}",
    otherWays: 'Other ways to save "{{text}}"',
    edit: 'Edit "{{text}}"',
    instead: "{{title}} instead",
    makeIt: {
      vital: "Make it a vital",
      symptom: "Make it a symptom",
      dose: "Make it a dose",
      note: "Make it a note",
      event: "Make it an event",
      todo: "Make it a todo",
      medication: "Make it a new medication",
      provider: "Make it a new provider",
    },
    you: "You",
    cantSaveYet: "can't be saved yet",
    announce_one: "{{count}} card: {{cards}}",
    announce_other: "{{count}} cards: {{cards}}",
    oneNewItem: "Add one new medication or provider at a time: remove this one, or save it after.",
    repeats: "{{name}} is already on this line. Save gives it once.",
    repeatsUnnamed: "This med time is already on this line. Save gives it once.",
    gives: "{{name}} on this line already gives this. Saving both logs it twice.",
    givesUnnamed: "A med time on this line already gives this. Saving both logs it twice.",
    opensAdd: {
      medication: "Opens Add a medication to finish",
      provider: "Opens Add a provider to finish",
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

import { defineNamespace } from "../namespace";

// The entry page's sections: time, place, repeat, linked providers, todos and events, visit prep's entry point and sharing, and a note's photo line.
export const entrySections = defineNamespace("entrySections", {
  time: {
    change: "Change when it happened",
    dialog: "When it happened",
  },
  place: {
    title: "Going to",
    label: "Place",
    prefix: "Place:",
    add: "Add a place",
    from: "from {{provider}}",
    home: "Home",
    none: "No saved places",
  },
  repeat: {
    none: "Doesn't repeat",
    some: "Repeats",
    button: "Repeat: {{label}}",
  },
  providers: {
    linked: "Linked contacts",
    suggested: "Suggested",
    suggestedList: "Suggested contacts",
    notSaved: "Couldn't save this entry, so nothing was linked.",
  },
  todos: {
    title: "Todos",
    link: "Link a todo",
    open: "Open todos",
    done: "Done todos",
    you: "you",
    former: "Former member",
    empty: {
      note: "No todos linked to this note.",
      event: "No todos linked to this event.",
      labResults: "No todos linked to these lab results.",
      paperwork: "No todos linked to this paperwork.",
    },
    remove: {
      note: "Remove “{{title}}” from this note",
      event: "Remove “{{title}}” from this event",
      labResults: "Remove “{{title}}” from these lab results",
      paperwork: "Remove “{{title}}” from this paperwork",
    },
    picker: {
      label: "Find a todo to link",
      placeholder: "Search open todos",
      noMatch: "No open todos match",
      none: "No open todos to link",
    },
  },
  // An event's linked vitals, doses, symptoms, notes and lab results.
  eventEntries: {
    title: "Linked entries",
    link: "Link an entry",
    empty: "Nothing is linked to this event yet.",
    remove: "Remove “{{name}}” from this event",
    removed: "Removed from {{event}}: {{name}}",
    picker: {
      label: "Find an entry to link",
      placeholder: "Search vitals, doses, symptoms, notes",
      noMatch: "No entries match",
      none: "No entries to link",
    },
  },
  // The events an entry belongs to.
  entryEvents: {
    title: "Events",
    link: "Link an event",
    remove: "Remove this from “{{name}}”",
    removed: "Removed from {{event}}: {{name}}",
    picker: {
      label: "Find an event to link",
      placeholder: "Search events",
      noMatch: "No events match",
      none: "No events to link",
    },
  },
  // A paper's summary, a field of its own apart from its notes.
  summary: {
    title: "Summary",
    add: "Add",
    addSummary: "Add a summary",
    editSummary: "Edit summary",
    label: "Summary",
  },
  // The medications a paper names.
  entryMedications: {
    title: "Medications",
    link: "Link a medication",
    remove: "Remove “{{name}}” from this paperwork",
    removed: "Removed from {{name}}: {{medication}}",
    picker: {
      label: "Find a medication to link",
      placeholder: "Search medications",
      noMatch: "No medications match",
      none: "No medications to link",
    },
  },
  // Choosing a new paper's files, before it is saved.
  paperFiles: {
    pdf: "Choose PDF",
    camera: "Take Photo",
    photos: "Choose Photos",
    pdfBetter: "A PDF reads better.",
    // On the website, in place of the photo buttons.
    websitePdfOnly: "The website takes PDFs only.",
    // Over the three ways to choose, once a file is there.
    another: "Add a file",
    chosen: "Chosen files",
    removed: "Removed: {{name}}",
  },
  // Either picker's choice: when, after what it is ("Vital · Yesterday, 2:00 PM") or an event's contacts.
  linkWhen: "{{day}}, {{time}}",
  linkContacts: "{{name}} and {{count}} more",
  labResults: {
    title: "Results",
    none: "No results for this test.",
    // A test's page: its numbers over time, and what the drawing is called aloud.
    graph: {
      name_one: "{{test}}: {{count}} result, {{from}} to {{to}}",
      name_other: "{{test}}: {{count}} results, {{from}} to {{to}}",
      nameIn_one: "{{test}} in {{unit}}: {{count}} result, {{from}} to {{to}}",
      nameIn_other: "{{test}} in {{unit}}: {{count}} results, {{from}} to {{to}}",
      noUnit: "No unit",
      words: "Results in words are only in the list.",
    },
    add: "Add",
    addResults: "Add results",
    editResults: "Edit results",
    // The sheet: a block per test on the report.
    test: "Test",
    result: "Result",
    unit: "Unit",
    low: "Range low",
    high: "Range high",
    rangeText: "Range in words",
    flag: "Flag",
    noFlag: "None",
    newTest: "New test",
    noSuggestions: "No suggestions: keep typing to use your own words",
    remove: "Remove",
    addTest: "Add a test",
    addAnother: "Add another test",
    thousands: "Type the number without a thousands separator.",
    notNumber: "Type a number, or give the range in words.",
  },
  share: {
    label: "Share",
    copied: "Link copied",
    failed: "Couldn't copy the link. Copy it here:",
    field: "Link to this entry",
  },
  // A note's or event's Files band (the documents list's display).
  files: {
    title: "Files",
    // Add's label: the notes editor's add-image icon with these words, so the icon-only button reads the same.
    add: "Add image",
    stack_one: "{{count}} file",
    stack_other: "{{count}} files",
    // Chosen for a paper somebody else deleted before they were stored.
    paperDeleted_one: "The paper was deleted, so its file wasn’t kept.",
    paperDeleted_other: "The paper was deleted, so its files weren’t kept.",
  },
  // A photo placed in a note, where its picture isn't shown (the timeline's rows).
  photo: "Photo",
});

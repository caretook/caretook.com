import { defineNamespace } from "../namespace";

// Todos' shared pieces.
export const todos = defineNamespace("todos", {
  // The Todos list: empty (by who's shown, the tag and the text on), its sections.
  empty: {
    everyone: {
      plain: "No open todos.",
      tag: "No open todos tagged “{{tag}}”.",
      text: "No open todos matching “{{text}}”.",
      tagText: "No open todos tagged “{{tag}}” matching “{{text}}”.",
    },
    mine: {
      plain: "Nothing assigned to you.",
      tag: "Nothing assigned to you tagged “{{tag}}”.",
      text: "Nothing assigned to you matching “{{text}}”.",
      tagText: "Nothing assigned to you tagged “{{tag}}” matching “{{text}}”.",
    },
    unassigned: {
      plain: "No todos need someone.",
      tag: "No todos tagged “{{tag}}” need someone.",
      text: "No todos matching “{{text}}” need someone.",
      tagText: "No todos tagged “{{tag}}” matching “{{text}}” need someone.",
    },
    // Status Done with nothing to list: none done yet, or none the other filters or the search keep.
    done: { plain: "No done todos yet.", narrowed: "No done todos match." },
  },
  section: { overdue: "Overdue", today: "Today", undated: "No due date" },
  // The timeline's one line for what's due.
  strip: {
    overdue: {
      lead: "Overdue",
      line: "Overdue: {{title}}",
      lineMore_one: "Overdue: {{title}} · +{{count}} more",
      lineMore_other: "Overdue: {{title}} · +{{count}} more",
    },
    today: {
      lead: "Today",
      line: "Today: {{title}}",
      lineMore_one: "Today: {{title}} · +{{count}} more",
      lineMore_other: "Today: {{title}} · +{{count}} more",
    },
    more_one: "+{{count}} more",
    more_other: "+{{count}} more",
  },
  // The Link to box and its choices.
  link: {
    chip: { all: "All", provider: "Providers", event: "Events", medication: "Meds", note: "Notes" },
    past: "Past",
    stopped: "Stopped",
    medication: "Medication",
    label: "Link to",
    types: "Link type",
    placeholder: "Link to a provider, medication, note or event",
    start: "Type to find a provider, medication, note or event",
    preparing: "Preparing search…",
    unavailable: "Search isn't available on this device",
    noMatch: "Nothing to link matches",
  },
  row: {
    repeats: "Repeats",
    partOf: "Part of <parent>{{title}}</parent>",
    // Its subtasks: `count` is how many it has.
    progress_one: "{{done}} of {{count}} done",
    progress_other: "{{done}} of {{count}} done",
  },
  tick: {
    done: "Mark “{{title}}” done",
    reopen: "Reopen “{{title}}”",
    // `count` is how many subtasks it has.
    waiting_one: "“{{title}}”: {{done}} of {{count}} steps done",
    waiting_other: "“{{title}}”: {{done}} of {{count}} steps done",
    progress: "{{done}} of {{total}}",
    parentReady: "Mark “{{title}}” done too?",
    markDone: "Mark done",
  },
  menu: {
    label: "Actions for {{title}}",
    addSubtask: "Add step",
    edit: "Edit",
    moveUp: "Move up",
    moveDown: "Move down",
    reopen: "Reopen",
    delete: "Delete",
  },
  repeatDelete: {
    title: "Delete this repeating todo?",
    message:
      "Skip this one and the next “{{title}}” comes on its day, or delete it and stop repeating. Its notes are removed for everyone in the care group.",
    skip: "Skip this one",
    stop: "Delete and stop repeating",
  },
  quickAdd: {
    addTo: "Add a step to {{title}}",
    close: "Stop adding steps to {{title}}",
    todo: { label: "New todo", placeholder: "Add a todo", add: "Add todo" },
    subtask: { label: "New step", placeholder: "Add a step", add: "Add step" },
    adding: "Adding…",
  },
  // A provider's, medication's or event's open todos. `you` is only an assignee's chip.
  linked: { title: "Todos", list: "Open todos", you: "you", formerMember: "Former member" },
  writeFailed: "Couldn't save that. Try again.",
});

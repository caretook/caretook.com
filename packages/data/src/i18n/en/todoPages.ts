import { defineNamespace } from "../namespace";

// The todo pages: the Todos list, its add and edit sheets, and a todo's own page.
export const todoPages = defineNamespace("todoPages", {
  list: {
    title: "Todos",
    done: "Done",
    showMore: "Show more",
  },
  filters: {
    search: "Search todos",
    placeholder: "Search todos",
    label: "Filter todos",
  },
  sheet: {
    addTitle: "Add a todo",
    editTitle: "Edit todo",
  },
  form: {
    todo: "Todo",
    placeholder: "e.g. Call the pharmacy",
    due: "Due",
    time: "Time",
  },
  assignee: {
    legend: "Assigned to",
    label: "Assign to",
    placeholder: "Unassigned: anyone can do it",
    noMembers: "No members match",
    create: 'Assign to "{{name}}" (not in the group)',
    outside: "{{name}} (not in the group)",
    clear: "Clear the assignee",
    nobody: "Unassigned (anyone)",
  },
  repeat: {
    legend: "Repeat",
    none: "Doesn't repeat",
    // A repeat it can't put in words.
    some: "Repeats",
    button: "Repeat: {{label}}",
    needsDay: "Choose a due day to repeat",
  },
  links: {
    title: "Linked to",
    boxLabel: "Link to",
    boxPlaceholder: "Provider, medication, note or event",
    provider: "Provider",
    medication: "Medication",
    chosenProvider: "Chosen provider",
    chosenMedication: "Chosen medication",
    removed: "Removed item",
    cancelled: "{{name}} (cancelled)",
    remove: "Remove link to {{name}}",
    stopped: "Stopped {{date}}",
    eventChip: "{{title}} · {{when}}",
    eventWhen: "{{day}} {{time}}",
    eventAllDay: "{{day}} · All day",
    saveFailed: "That didn't save. Try again.",
  },
  page: {
    // The screen a todo's page goes back to (todoOrigin.ts).
    back: {
      timeline: "Timeline",
      todos: "Todos",
      todo: "Todo",
      planner: "Planner",
      search: "Search",
      provider: "Provider",
      medication: "Medication",
      note: "Note",
      event: "Event",
      labResults: "Lab results",
    },
    backTo: { timeline: "Back to timeline", todos: "Back to todos" },
    deleted: "This todo was deleted.",
    details: { title: "Details", assigned: "Assigned to", due: "Due" },
    due: {
      none: "No due date",
      at: "{{day}} at {{time}}",
      // Under the due day; the badge beside the title says Overdue.
      late_one: "{{count}} day late",
      late_other: "{{count}} days late",
    },
    doneBy: "Done by {{name}} · {{day}} at {{time}}",
    doneByMe: "Done by you · {{day}} at {{time}}",
    someone: "someone",
    badge: { done: "Done", overdue: "Overdue" },
    status: {
      // `count` is how many subtasks it has.
      waiting_one: "{{done}} of {{count}} steps done. It's done when they are.",
      waiting_other: "{{done}} of {{count}} steps done. It's done when they are.",
    },
    subtasks: "Steps",
    notes: {
      title: "Notes",
      writer: "Shared with the care group: what the pharmacy said, numbers, what's left to do.",
      reader: "Shared with the care group. You can view these notes.",
      label: "Notes on {{title}}",
    },
  },
});

import { defineNamespace } from "../namespace";

// Words several areas share. One region per area: an area appends at the end
// of its own region only. Add a word here once a second area needs it; until
// then it belongs to its area's own namespace.
export const common = defineNamespace("common", {
  // Shared by every area (the kit, buttons, states).
  language: {
    label: "Language",
    failed: "That language couldn't be loaded. Check your connection and try again.",
  },
  kit: {
    cancel: "Cancel",
    chooseDate: "Pick a date",
    clearDate: "Clear date",
    clearFilter: "{{label}}: clear this filter",
    close: "Close",
    // A required date left empty.
    dateMissing: "Choose a date.",
    // Saved with a part of a required date (and time) blank.
    dateTimeUnfinished: "Finish the date and time.",
    dateUnfinished: "Finish the date.",
    // Saved with only part of a date typed (a month and no year).
    dayUnfinished: "Finish the date, or clear it.",
    discard: "Discard",
    discardMessage: "What you changed here won't be saved.",
    discardTitle: "Discard changes?",
    dismiss: "Dismiss",
    filter: "Filter",
    filtersOn: "Filters on",
    filterOn: "Filter, {{count}} on",
    goBack: "Go back",
    hourOf: "{{label}} hour",
    keepEditing: "Keep editing",
    minuteOf: "{{label}} minute",
    nextMonth: "Next month",
    noMatches: "No matches",
    noTime: "No time",
    previousMonth: "Previous month",
    remove: "Remove {{label}}",
    slow: "This is taking a while.",
    // After a form tab's name, to a screen reader: "Details, filled in, has an error".
    tabCheck: "check it",
    tabError: "has an error",
    tabFilled: "filled in",
    tryAgain: "Try again",
    undo: "Undo",
    via: "via {{name}}",
    filterSheet: {
      any: "Any",
      clearAll: "Clear all",
      from: "From",
      keepOpen: "Keep sections open",
      keepOpenHelp: "Show every section unfolded when this opens.",
      // "Show N <rows>" and "No <rows> match": each list names its own rows (the timeline's are entries).
      show: {
        entries_one: "Show {{count}} entry",
        entries_other: "Show {{count}} entries",
        medications_one: "Show {{count}} medication",
        medications_other: "Show {{count}} medications",
        providers_one: "Show {{count}} contact",
        providers_other: "Show {{count}} contacts",
        todos_one: "Show {{count}} todo",
        todos_other: "Show {{count}} todos",
        items_one: "Show {{count}} item",
        items_other: "Show {{count}} items",
      },
      showNone: {
        entries: "No entries match",
        medications: "No medications match",
        providers: "No contacts match",
        todos: "No todos match",
        items: "No items match",
      },
      to: "To",
    },
    activeFilters: {
      cleared: "Filters cleared",
      people: "{{section}}: {{names}}",
      removed: "Filter off: {{label}}",
      // A date range's chip with one end.
      since: "From {{day}}",
      until: "To {{day}}",
      result: {
        entries_one: "{{count}} entry",
        entries_other: "{{count}} entries",
        medications_one: "{{count}} medication",
        medications_other: "{{count}} medications",
        providers_one: "{{count}} contact",
        providers_other: "{{count}} contacts",
        todos_one: "{{count}} todo",
        todos_other: "{{count}} todos",
        items_one: "{{count}} item",
        items_other: "{{count}} items",
      },
    },
  },
  actions: {
    delete: "Delete",
    done: "Done",
    edit: "Edit",
    loading: "Loading…",
    save: "Save",
    saving: "Saving…",
  },
  time: {
    today: "Today",
    yesterday: "Yesterday",
    tomorrow: "Tomorrow",
    justNow: "just now",
    inPlace: "{{time}} in {{place}}",
    and: "{{first}} and {{last}}",
  },
  errors: {
    generic: "Something went wrong",
    forbidden: "You don't have permission to do that.",
    signedOut: "Your session ended. Sign in again.",
  },
  // App frame and care groups: the frame, settings, account security, setup and getting started.
  errorPage: {
    title: "Error",
    notFoundTitle: "404",
    notFound: "Page not found.",
    unexpected: "An unexpected error occurred.",
    // The support address follows, as a link.
    help: "If this keeps happening, email us:",
  },
  // Where a camera or microphone feature would be, on a phone that can't run it: one line, the same everywhere.
  phone: {
    update: "Update iOS to use this",
    unsupported: "This phone doesn't support it",
    // The phone can, and Apple Intelligence is switched off in its settings.
    // The feature's name is never broken over two rows (a no-break space).
    off: "Turn on Apple\u00a0Intelligence to use this",
    // It is on, and the phone is still fetching its model: nothing to do but wait.
    notReady: "Apple\u00a0Intelligence is still getting ready. Try again later.",
  },
  // Timeline: entries, live notes, Jot (quick entry).
  // Medications.
  // Planner side: providers, events, todos, care periods, tags.
  // The rest of the app: profiles, search, calendars, booklet, connectors and their consent.
});

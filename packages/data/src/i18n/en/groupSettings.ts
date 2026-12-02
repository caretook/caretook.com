import { defineNamespace } from "../namespace";

// A group's settings pages.
export const groupSettings = defineNamespace("groupSettings", {
  calendar: {
    // Beside `settings.saved.pendingPage` once a change is kept: the same promise, in other words.
    offline:
      "Needs a connection to load these settings. A change you make offline waits here until the page loads again with you online and signed in.",
  },
  roles: {
    title: "Roles",
    section: "Group settings",
    about: "What people can do on an event.",
    list: "Roles",
    builtIn: "Built in",
    addedBy: "Added by {{name}}",
    // A group's own role whose creator's name isn't on this device.
    addedByMember: "Added by a member",
    hidden: "Hidden",
    used_one: "used {{count}} time",
    used_other: "used {{count}} times",
    hide: "Hide {{name}}",
    show: "Show {{name}}",
    rename: "Rename {{name}}",
    // The toast after a hide, with Undo.
    hiddenToast: "Hidden: {{name}}",
    renameTitle: "Rename role",
    save: "Save",
    // A new role named like a built-in one.
    builtInName: "That's the name of a built-in role.",
  },
  recent: {
    title: "Recent actions",
    section: "Group settings",
    about: "What you did on this device in the last 30 minutes. Undo takes one back.",
    list: "Recent actions",
    empty: "Nothing to undo here. Only what you did on this device in the last 30 minutes shows.",
    justNow: "Just now",
    minutesAgo: "{{minutes}} min ago",
    undoNamed: "Undo: {{action}}",
  },
});

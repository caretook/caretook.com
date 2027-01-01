import { defineNamespace } from "../namespace";

// A group's settings pages.
export const groupSettings = defineNamespace("groupSettings", {
  title: "Group settings",
  // The list's rows, in list order; a row with tabs names their page too.
  pages: {
    details: { label: "Details", description: "The care group's name, who sees new files, and its data" },
    members: { label: "Members", description: "Who's in the care group, and their roles" },
    assistants: {
      label: "Assistants",
      description: "Whether members may connect their own AI assistant",
    },
    calendar: {
      label: "Calendar & reminders",
      description: "Your reminder emails, calendar feed and what they say",
    },
    tags: {
      label: "Tags, symptoms & roles",
      description: "The group's tags, the symptoms it logs, and what people can do on an event",
    },
    recent: {
      label: "Recent actions",
      description: "What you did on this device in the last half hour, with Undo",
    },
  },
  // Details' tabs, by the page's id; the first is Group. `label` names them all.
  detailsTabs: { label: "Details pages", details: "Group", sharing: "Sharing", data: "Data" },
  // Names the tabs of Tags, symptoms & roles; each takes its page's own title.
  catalogTabs: "Tags, symptoms and roles pages",
  details: {
    group: { title: "Care group", name: "Name" },
    recipient: {
      title: "Care recipient",
      none: "This care group has no care recipient yet.",
      timeZone: "Time zone",
      timeZoneHelp: "Medication times follow this zone.",
      locationNote: "Change it in <location>{{name}}'s location</location>.",
      // The link goes to the recipient's profile, with an icon before its words.
      profileNote: "{{name}}'s name, birthday and details are on <profile>{{name}}'s profile</profile>.",
    },
    easy: {
      title: "Easy mode tiles",
      about: "Easy mode shows four big buttons that each open one short form.",
      tiles: "Tiles",
      picked: "Picked",
      shown: "Shown",
      tile: "Tile {{number}}",
      mode: {
        learned: "Learned from use",
        fixed: "A fixed set",
        custom: "Pick four",
      },
      help: {
        learned: "The four things logged most in the last 30 days.",
        // The fixed set follows: its four tiles, comma-separated.
        fixed: "The same four for everyone. {{tiles}}.",
        custom: "The four you choose.",
      },
    },
    files: {
      title: "Who sees new files",
      about:
        "The starting choice for who can see a file when it's added. Whoever adds it can pick another level, and it can be changed on the file later.",
      documents: "New profile documents",
      entries: "New files on timeline entries, contacts, medications, care periods and todos",
    },
    outside: {
      title: "What members may send outside Caretook",
      explained:
        "Members can choose to include titles, places and contacts' names in their own reminder emails, calendar feeds and Google Calendar. Turn this off to keep what leaves Caretook generic for everyone.",
      // Where this server has no Google set up.
      // store-build:
      explainedGoogleSoon:
        "Members can choose to include titles, places and contacts' names in their own reminder emails, calendar feeds and Google Calendar (coming soon). Turn this off to keep what leaves Caretook generic for everyone.",
      // store-build end
      // In the phone apps there (B-5326).
      explainedNoGoogle:
        "Members can choose to include titles, places and contacts' names in their own reminder emails and calendar feeds. Turn this off to keep what leaves Caretook generic for everyone.",
      label: "Let members include details",
      on: "Members may include details.",
      off: "Details stay private for everyone.",
    },
    delete: {
      title: "Delete care group",
      explained:
        "Deleting the care group removes everything in it for every member: the timeline, medications, contacts, todos and settings. Members' assistants stop, and Caretook's calendars, anything typed into them included, are removed from the Google accounts still connected. This can't be undone.",
      deleting: "Deleting…",
      confirmTitle: "Delete {{name}}?",
      typeName: "Type {{name}} to confirm",
    },
    errors: {
      tooLong: "Use {{max}} characters or fewer.",
      enterName: "Enter a name.",
      chooseZone: "Choose a time zone from the list.",
      checkName: "Check the care group's name.",
      checkZone: "Check the care recipient's time zone.",
      chooseTileMode: "Choose how the tiles are picked.",
      pickFour: "Pick four tiles.",
      pickDifferent: "Pick four different tiles.",
    },
  },
  calendar: {
    // Beside `settings.saved.pendingPage` once a change is kept: the same promise, in other words.
    offline:
      "Needs a connection to load these settings. A change you make offline waits here until the page loads again with you online and signed in.",
  },
  roles: {
    title: "Event roles",
    section: "Group settings",
    about: "What people can do on an event.",
    list: "Event roles",
    builtIn: "Built in",
    addedBy: "Added by {{name}}",
    // A group's own role whose creator's name isn't on this device.
    addedByMember: "Added by a member",
    archived: "Archived",
    used_one: "used {{count}} time",
    used_other: "used {{count}} times",
    archive: "Archive {{name}}",
    unarchive: "Unarchive {{name}}",
    rename: "Rename {{name}}",
    // The toast after an archive, with Undo.
    archivedToast: "Archived: {{name}}",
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

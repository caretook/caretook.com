import { defineNamespace } from "../namespace";

// The app frame's words the /app layout loads. Keep it small: it is in the app budget group.
export const frame = defineNamespace("frame", {
  sections: {
    label: "Group sections",
    timeline: "Timeline",
    planner: "Planner",
    medications: "Medications",
    providers: "Contacts",
  },
  group: {
    switch: "{{name}}: switch care group",
    switchIn: "{{name}}, {{period}}: switch care group",
    menu: "Care groups",
    choose: "Switch care group",
    new: "New care group",
    finishSetup: "Finish setting up",
    profile: "{{name}}'s profile",
    periods: "Care periods",
    booklet: "Print care booklet",
    settings: "Group settings",
    search: "Search this care group",
  },
  account: {
    menuFor: "Account menu for {{name}}",
    menu: "Account",
    settings: "Settings",
    reminders: "Reminders",
    /** Opens the help site, which is in English. */
    help: "Help",
    report: "Report a problem",
    groups: "Your care groups",
    fullApp: "Full app",
    admin: "Admin",
    theme: "Theme",
    system: "System",
    light: "Light",
    dark: "Dark",
    signOut: "Sign out",
  },
  reportFailed: {
    message: "The form couldn't load. You can email us instead:",
    again: "Try again",
  },
  signOut: {
    title_one: "{{count}} change hasn't reached the server",
    title_other: "{{count}} changes haven't reached the server",
    message_one: "Sign out and lose it?",
    message_other: "Sign out and lose them?",
    stay: "Stay signed in",
    anyway: "Sign out anyway",
    // When the last of them was sent while the question was up.
    sent: {
      title: "Nothing is waiting to send",
      message: "You can sign out now.",
      confirm: "Sign out now",
    },
    // When the device's copy couldn't be opened to count them.
    uncounted: {
      title: "We couldn't check for unsent changes",
      message: "Some changes on this device may not have reached the server. Sign out and lose them?",
    },
  },
  sync: {
    offline: "Offline",
    offlineWaiting_one: "Offline · {{count}} waiting",
    offlineWaiting_other: "Offline · {{count}} waiting",
    offlineHint: "Changes are saved on this device and sync later",
    failed: "Can't sync, retrying",
    failedWaiting_one: "Can't sync, retrying · {{count}} waiting",
    failedWaiting_other: "Can't sync, retrying · {{count}} waiting",
    failedHint: "The server couldn't save a change. It tries again soon.",
    stalledHint: "Nothing new has come in for a while. Caretook keeps trying.",
    failedToast: "Changes can't sync right now. They're kept on this device, and Caretook keeps trying.",
    details: "Sync status",
    syncing: "Syncing…",
    synced: "All changes synced",
    notSaved_one: "{{count}} not saved",
    notSaved_other: "{{count}} not saved",
    banner: "You're offline. Changes save on this device and sync when you reconnect.",
  },
  update: {
    ready: "A new version is ready",
    reload: "Reload",
  },
  stuck: {
    message: "Your notes aren't loading. Reload to fix it.",
  },
  /** A tap that needs a reload, held back while something in Jot isn't saved. */
  held: {
    message:
      "That needs a reload to open, and what's waiting in Jot would be lost. Save or remove it, then try again.",
  },
  install: {
    prompt: "Put Caretook on your home screen?",
    install: "Install",
    how: "Show me how",
    never: "Never show me again",
  },
  pull: {
    pull: "Pull to refresh",
    release: "Release to refresh",
    refreshing: "Refreshing",
  },
  announcement: {
    info: "Announcement",
    warning: "Important announcement",
    dismiss: "Dismiss announcement",
  },
  demo: {
    notice:
      "Don't enter any real health information. Expect everything you add to be deleted every few days.",
  },
  error: {
    notFoundTitle: "Not found",
    notFound: "This page doesn't exist, or you don't have access to it.",
    tryAgain: "Try again in a moment.",
    back: "Back to Caretook",
  },
  /** The links from a screen to its page of the help site. */
  helpPages: {
    invite: "More about inviting and roles on our help site",
    setup: "More about setting up on our help site",
    givingMedications: "More about logging doses on our help site",
    medTimes: "More about med times on our help site",
    messages: "More about these messages on our help site",
    easyMode: "More about Easy mode on our help site",
    carePeriods: "More about care periods on our help site",
    appointment: "More about preparing for a visit on our help site",
    eventRoles: "More about roles on an event on our help site",
    tags: "More about tags on our help site",
    booklet: "More about the care booklet on our help site",
    asNeeded: "More about as-needed medications on our help site",
    undo: "More about Undo and Recent actions on our help site",
  },
  /** Help pressed with no connection. */
  helpOffline: "Help needs a connection. Try again when you're back online.",
  /** The Jot button with lines waiting in it, unsaved. */
  jotWaiting_one: "Jot, {{count}} waiting",
  jotWaiting_other: "Jot, {{count}} waiting",
  undoFailed: "Couldn't undo that. Try again.",
  /** An edit's Undo toast, for every kind of record. */
  saved: "Saved: {{name}}",
  /** A series' "This and later" delete's Undo toast. */
  deletedLater: "Deleted: {{title}} and later visits",
  /** The same for a "This and later" cancel, and for a change of time, title, place or repeat. */
  cancelledLater: "Cancelled: {{title}} and later visits",
  savedLater: "Saved: {{title}} and later visits",
  /** That Undo refused: it would overwrite someone's work since. */
  undoLaterChanged: "Can't undo: these visits have changed or started since.",
  nudge: {
    help: {
      providers: "Add the contacts who help with {{name}}'s care?",
      medications: "Add {{name}}'s medications?",
    },
    entry: "Jot down your first entry?",
    invite: "Invite someone to help with {{name}}'s care?",
    connect: "Connect your AI assistant?",
    contact: "How can the others reach you?",
    contactAlone: "Add how people can reach you?",
    open: "Open",
    never: "Don't ask again",
  },
});

import { defineNamespace } from "../namespace";

// A person's settings, but the account's, and the parts every settings page shares.
export const settings = defineNamespace("settings", {
  title: "Settings",
  // Each row's name (the list, its page's heading and title) and its line in the list, by its page's id.
  pages: {
    account: { label: "Account", description: "Your profile, contact details, sign-in and data" },
    display: { label: "Display", description: "Language, units, timeline layout and easy mode" },
    devices: { label: "Devices", description: "Where you're signed in, and signing a device out" },
    "not-saved": {
      label: "Changes not saved",
      description: "Changes from this device the server didn't save",
    },
    flags: { label: "Flags", description: "Turn unfinished features on or off on this device, for testing" },
  },
  // Account's tabs, by the page's id; the first is Profile. `label` names them all.
  accountTabs: {
    label: "Account pages",
    account: "Profile",
    contact: "Contact",
    "sign-in": "Sign-in",
    data: "Data",
  },
  // The list's last row: the help site (in English), outside the app.
  helpSite: { label: "Help", description: "Guides to using Caretook, on our help site" },
  // The Flags page: each unfinished feature's switch for this device.
  flags: {
    help: "Unfinished features are on by default here. Switch one off to see the app without it. This is kept on this device only.",
    changed: "Changed on this device",
    reset: "Reset all",
    none: "There are no flags right now.",
  },
  // How a save went, on every settings page.
  saved: {
    done: "Saved.",
    // Offline, or the session ended: true of both.
    pending: "Saved on this device. It'll sync when you're online and signed in.",
    // A change only its own page sends (Calendar & reminders).
    pendingPage:
      "Saved on this device. It's sent when this page next loads while you're online and signed in.",
    failed: "Couldn't save that. Try again.",
  },
  notSet: "Not set",
  // Storage used by documents, on the group's details page and the account page.
  storage: {
    group: { title: "Document storage", about: "Documents added to this care group." },
    person: { title: "Your document storage", about: "Documents you've added, across your care groups." },
    used: "{{used}} of {{limit}}",
    bar: "Storage used",
  },
  // The files that fill the group's search, on its Data tab.
  mostWords: {
    title: "Files with the most words",
    about: "Search keeps the words of the files in this care group, up to a limit.",
    used: "{{percent}}% of the limit used",
    full: "Search is full: new files are saved, but search won't find their words.",
    bar: "Search used",
    share: "{{percent}}% of the limit",
    little: "Under 0.1% of the limit",
    help: 'Remove a file you don\'t need to make room. A file saved while search was full can be searched after you open it and tap "Read this file".',
  },
  layout: {
    title: "Layout",
    options: "View options",
    rows: "Condensed",
    cards: "Full",
  },
  units: {
    title: "Units",
    help: "How vitals show for you. Everyone in your care groups can pick their own.",
    measure: {
      temperature: "Temperature",
      weight: "Weight",
      glucose: "Blood sugar",
      volume: "Fluid volume",
      energy: "Food energy",
    },
  },
  timeline: {
    title: "Timeline layout",
    help: "How entries show on your timelines. You can also switch it on the timeline itself.",
    easyMode: "Easy mode",
    easyHelp: "A simpler timeline in large type. You can also switch it on the timeline itself.",
    easyAlways: "Always",
    easyNever: "Never",
  },
  scanLight: {
    title: "Scanner light",
    says: {
      never: "Never comes on by itself.",
      dark: "Comes on by itself only in the dark.",
      dim: "Comes on by itself in dim rooms.",
      most: "Comes on by itself in most rooms.",
      always: "Always comes on.",
    },
    never: "Never",
    always: "Always",
    reset: "Reset",
    lookOn: "Last scan {{seen}}, light on · set to {{limit}}",
    lookOff: "Last scan {{seen}}, light off · set to {{limit}}",
  },
  contact: {
    offline: "Needs a connection to show and edit your contact details.",
    check: "Check the highlighted fields.",
    help: "Your groups see these only where you tick them below. A group can also have its own details for you, and then it sees those instead.",
    // What each group sees: three ticks under each group's name, saved as they're made.
    groups: {
      title: "What each group sees",
      help: "Everyone in a group sees what you tick for it. A group you join later sees nothing until you tick it.",
      none: "None on your account",
      offline: "Needs a connection to change what a group sees.",
    },
    email: "Contact email",
    emailHelp: "Your sign-in email ({{email}}) stays private unless you enter it here.",
    address: "Address",
  },
  devices: {
    offline: "Needs a connection to show your devices and assistants, and to sign them out.",
    help: "Where you're signed in. Sign out a device you no longer use, or one you've lost.",
    current: "This device",
    lastActive: "Last active {{when}}",
    none: "You're not signed in anywhere else.",
    signOut: "Sign out",
    signOutOf: "Sign out {{device}}, last active {{when}}",
    signOutOthers: "Sign out everywhere else",
    signOutTitle: "Sign out {{device}}?",
    signOutOthersTitle: "Sign out everywhere else?",
    signOutMessage:
      "It goes to sign-in the next time it's online, and stops getting updates within 15 minutes.",
    signOutOthersMessage_one:
      "The other device goes to sign-in the next time they're online. This device stays signed in.",
    signOutOthersMessage_two:
      "Both other devices go to sign-in the next time they're online. This device stays signed in.",
    signOutOthersMessage_other:
      "All {{count}} other devices go to sign-in the next time they're online. This device stays signed in.",
    signingOut: "Signing out…",
    signedOut: "Signed out {{device}}.",
    signedOutOthers: "Signed out everywhere else.",
    signOutFailed: "Couldn't sign that device out. Try again.",
    // A device's name from its user agent: the browser and the system keep their own names.
    name: {
      unknown: "Unknown device",
      unknownBrowser: "Unknown browser",
      browserOn: "{{browser}} on {{os}}",
    },
  },
  assistants: {
    title: "Connected assistants",
    none: "You haven't connected an AI assistant to a care group.",
    // A link to that group's Assistants page.
    connect: "How to connect an assistant to {{group}}",
    // Stands for a group whose name isn't known, inside the sentences below.
    unnamedGroup: "a care group",
    connected: "Connected {{when}}",
    lastUsed: "Last used {{when}}",
    notUsed: "Not used yet",
    disconnect: "Disconnect",
    disconnectFrom: "Disconnect {{name}} from {{group}}",
    disconnectTitle: "Disconnect {{name}}?",
    disconnectTitleClosing: "Disconnect?",
    disconnectMessage: "It stops reaching {{group}} at once. You can connect it again later.",
    disconnecting: "Disconnecting…",
    disconnected: "Disconnected {{name}} from {{group}}.",
    disconnectFailed: "Couldn't disconnect that assistant. Try again.",
  },
  notSaved: {
    help: "Changes from this device the server didn't save. The rest of your group never saw them: make them again if they still matter, then dismiss them here.",
    none: "Every change from this device was saved.",
    tryAgain: "Try again",
    dismiss: "Dismiss",
    dismissAll: "Dismiss all",
    unreachable: "Couldn't reach the server. Try again later.",
    // After a line that stands for several.
    changes_one: "{{count}} change",
    changes_other: "{{count}} changes",
  },
});

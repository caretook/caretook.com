import { defineNamespace } from "../namespace";

// Setting up a group, and conditions.
export const setup = defineNamespace("setup", {
  meta: { setup: "Set up", welcome: "Welcome" },
  // Each step: its progress label, its page's heading and the line under it.
  steps: {
    providers: {
      label: "Providers",
      title: "Who helps with {{name}}'s care?",
      description: "Doctors, clinics, pharmacies and anyone else. Medications and visits can link to them.",
    },
    profile: {
      label: "Allergies and conditions",
      title: "Allergies and conditions",
      description: "What everyone helping {{name}} should know.",
    },
    medications: {
      label: "Medications",
      title: "Medications",
      description: "What {{name}} takes, and when.",
    },
    period: {
      label: "Care period",
      title: "Where is {{name}}'s care happening?",
      description: "At home, in a hospital or somewhere else.",
    },
  },
  progress: { label: "Setup steps", step: "Step {{at}} of {{total}}", done: "(done)" },
  frame: {
    later: "Skip for now",
    next: "Next",
    nextStep: "Next: {{step}}",
  },
  // The steps' forms and what has been added.
  add: { provider: "Add a provider", medication: "Add a medication", period: "Add a care period" },
  added: { title: "Added", providers: "Added providers", medications: "Added medications" },
  welcome: {
    title: "Welcome to {{name}}'s care group",
    invite: "Invite someone",
    settings: "Group settings",
  },
  // The profile's two sections: Allergies (its lines are the medications' and the profile's) and Conditions.
  allergies: {
    title: "Allergies",
    edit: "Edit<hidden> allergies</hidden>",
    add: "Add<hidden> allergies</hidden>",
    clear: "Clear<hidden> No known allergies</hidden>",
  },
  conditions: {
    title: "Conditions",
    add: "Add<hidden> a condition</hidden>",
    clear: "Clear<hidden> No known conditions</hidden>",
    noActive: "No active conditions.",
    past: "Past",
    medications: "Medications for it",
    gone: "This condition was deleted.",
    sheet: {
      title: "Condition",
      add: "Add a condition",
      addFor: "Add a condition for {{name}}",
      edit: "Edit {{name}}",
      editFallback: "Edit condition",
    },
    view: {
      status: "Status",
      since: "Since",
      ended: "Ended",
      notRecorded: "Not recorded",
      note: "Note",
      markResolved: "Mark resolved",
      markActive: "Mark active again",
      confirmTitle: "Delete {{name}}?",
      confirmActive:
        "Only for a mistake: it comes off the profile everywhere. If it's over, mark it resolved instead.",
      confirmPast: "Only for a mistake: it comes off the profile everywhere, Past included.",
      warning: "Its history's wording is erased for everyone.",
      warningDetail:
        "Every change on the timeline loses what it said. Undo brings it all back, but only on this device, and only until the app reloads.",
    },
    form: {
      name: "Condition",
      nameExample: "e.g. High blood pressure",
      noSuggestions: "No suggestions: keep typing to use your own words",
      sinceYear: "Since: year",
      endYear: "Ended: year",
      yearExample: "e.g. 2015",
      month: "Month",
      noMonth: "No month",
      note: "Note",
      noteExample: "e.g. Diet-controlled",
      diagnosedBy: "Diagnosed by",
      managedBy: "Managed by",
      managersChips: "Providers who manage it",
      addManager: "Add a provider who manages it",
      searchProviders: "Search the group's providers",
      noProviders: "No providers match",
      noOtherProviders: "No other providers match",
      status: "Status",
      active: "Active",
      resolved: "Past (resolved)",
      submit: "Add condition",
    },
    undo: { deleted: "Deleted: {{name}}" },
  },
  install: {
    title: "Put Caretook on your home screen",
    intro: "Caretook opens from your home screen like any other app.",
    button: "Install",
    nothing: "There's nothing to do here: go on with Next.",
    ios: {
      share: "Tap Share in your browser (it may be behind the … menu).",
      choose: "Choose Add to Home Screen.",
      add: "Tap Add.",
    },
    // Chrome's own labels, from Google's help in each language.
    chrome: {
      more: "Tap More (⋮) next to the address bar.",
      choose: "Choose Install and create shortcut, then Install.",
      follow: "Follow the steps on the screen.",
    },
    // Samsung Internet's, Edge's and Firefox's own labels, from each browser's help.
    samsung: {
      menu: "Tap the menu (☰) at the bottom of the screen.",
      add: "Choose Add page to.",
      home: "Choose Home screen.",
    },
    edge: {
      menu: "Tap the menu (…) at the bottom of the screen.",
      add: "Choose Add to phone.",
      follow: "Follow the steps on the screen.",
    },
    firefox: {
      menu: "Tap the menu (⋮) next to the address bar.",
      add: "Choose Add app to Home screen.",
      confirm: "Tap Add.",
    },
    // Any other browser: the labels differ, so this names none.
    menu: {
      open: "Open your browser's menu.",
      choose: "Choose the option to install the app or add it to your home screen.",
    },
  },
});

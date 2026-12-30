import { defineNamespace } from "../namespace";

// Setting up a group, and conditions.
export const setup = defineNamespace("setup", {
  meta: { setup: "Set up" },
  // Each step: its progress label, its page's heading and the line under it.
  steps: {
    providers: {
      label: "Contacts",
      title: "Who helps with {{name}}'s care?",
      description:
        "Doctors, pharmacies, family, neighbors. A name is enough. A phone number makes them one tap to call.",
    },
    medications: {
      label: "Medications",
      title: "What does {{name}} take?",
      description: "Prescriptions, vitamins, anything from the drugstore. A name is enough to start.",
    },
  },
  progress: { label: "Setup steps", step: "Step {{at}} of {{total}}", done: "(done)" },
  // The one foot button: while the step holds nothing, then the next step by name, or the last step's.
  frame: {
    skip: "Skip, add these any time",
    nextStep: "Next: {{step}}",
    done: "Done",
  },
  // The steps' forms and what has been added.
  add: { provider: "Add a contact", medication: "Add a medication" },
  // A step's scan button, which names what to point the camera at, and the rule between it and the form.
  scanFirst: {
    providers: "Scan a care team list",
    medications: "Scan a label or a list",
    orType: "or type one in",
  },
  added: {
    title: "Added",
    providers: "Added contacts",
    medications: "Added medications",
    more: "and {{count}} more",
  },
  // The profile's two sections: Allergies (its lines are the medications' and the profile's) and Conditions.
  allergies: {
    title: "Allergies",
    add: "Add<hidden> an allergy</hidden>",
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
      sinceYear: "Year started",
      sinceMonth: "Month started",
      endYear: "Ended: year",
      yearExample: "e.g. 2015",
      month: "Month",
      noMonth: "No month",
      note: "Note",
      noteExample: "e.g. Diet-controlled",
      diagnosedBy: "Diagnosed by",
      managedBy: "Managed by",
      managersChips: "Contacts who manage it",
      addManager: "Add a contact who manages it",
      searchProviders: "Search the group's contacts",
      noProviders: "No contacts match",
      noOtherProviders: "No other contacts match",
      status: "Status",
      active: "Active",
      resolved: "Past (resolved)",
      submit: "Add condition",
    },
    undo: { deleted: "Deleted: {{name}}" },
  },
  // The app, offered on the web before the first step, on each step and after the last.
  app: {
    title: "Get the Caretook app first",
    line: "Setting up {{name}}'s group is quicker there, and so is every day after. Your account is the same.",
    lineComputer:
      "Setting up {{name}}'s group is quicker on your phone, and so is every day after. Your account is the same.",
    readyTitle: "{{name}}'s group is ready. Now put it in your pocket.",
    readyLine: "Everything you just added is waiting in the app.",
    reasons: {
      scan: {
        title: "Scan instead of typing",
        line: "Point the camera at a pill bottle, a medication list or a care team sheet.",
      },
      reminders: { title: "Reminders that reach you", line: "When a dose or a visit is due." },
      offline: { title: "Works without a signal", line: "In the waiting room, the basement, the car." },
    },
    code: {
      title: "Point your phone's camera here",
      line: "It opens the store on your phone.",
      // The code couldn't be drawn: only the stores' buttons show.
      noCode: "Find Caretook in your phone's store",
      label: "A code that opens the app's page in your phone's store",
    },
    // Each store's own words for its button.
    appStore: "Download on the App Store",
    googlePlay: "Get it on Google Play",
    notNow: {
      browser: "Not now, set up in the browser",
      computer: "Not now, set up on this computer",
      timeline: "Not now, go to the timeline",
    },
    scans: "The app scans a list with the camera.",
    get: "Get the app",
  },
  install: {
    title: "Put Caretook on your home screen",
    intro: "Caretook opens from your home screen like any other app.",
    button: "Install",
    nothing: "There's nothing to do here.",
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

import { defineNamespace } from "../namespace";

// The care booklet: its setup screen, the page header, the cover, and the reference pages (front, routine,
// medication list, weekly chart, emergency sheet, providers, contacts, medication changes).
export const booklet = defineNamespace("booklet", {
  setup: {
    meta: "Care booklet",
    back: "Back",
    title: "Care booklet",
    pagesToPrint: "Pages to print",
    selectAll: "Select all",
    unselectAll: "Unselect all",
    print: "Print",
    nonePicked: "No pages ticked to print.",
    // In the Android app, which can't print: over the pages, there to read.
    printOnWeb: "To print it, open Caretook in a web browser at caretook.com.",
  },
  header: {
    printed: "Printed {{date}}",
  },
  pages: {
    cover: {
      title: "Cover",
      purpose: "What's in this booklet, how to mark each page, and how to bring filled sheets back.",
    },
    front: {
      purpose: "Who they are: birthday, code status, allergies, conditions and the note for helpers.",
    },
    routine: {
      purpose: "The recipient's meals, getting around, sleep, likes and dislikes, from their profile.",
    },
    medications: {
      purpose:
        "Current medications with their prescribers, recent stops and who to call, under the allergies.",
    },
    weekly: {
      title: "Weekly medication chart",
      purpose: "This week's chart for the bedside: a box for each dose to mark as it's given.",
      marks: "Mark each dose G (given), S (skipped) or R (refused) and add your initials.",
    },
    emergency: {
      purpose:
        "For an emergency: code status, who to call, insurance, medications, allergies and the care team.",
    },
    labResults: {
      title: "Lab results",
      purpose: "Each test's latest result from the past 12 months, with the report's normal range.",
    },
    providers: {
      title: "All contacts",
      purpose: "Everyone and everywhere saved in Contacts: each one's specialty, phone numbers and address.",
    },
    contacts: {
      title: "Care team contacts",
      purpose:
        "Who to call: the emergency order, the care team, contacts with after-hours numbers, and pharmacies.",
    },
    medicationChanges: {
      title: "Medication changes",
      purpose: "Rows to write down medication changes, for a member to confirm in Caretook.",
      marks:
        "Write each change on its own row and tick New, Changed or Stopped. A Caretook member confirms each change in the app before it counts.",
    },
  },
  cover: {
    inBooklet: "In this booklet",
    readOnly: "Read only",
    photosTitle: "Bringing sheets back",
    photoSteps: {
      flat: "One sheet per photo, laid flat, in good light.",
      whole: "Get the whole page in the frame, with its title and printed date readable.",
      give: "Give the photos to a Caretook member. Their connected AI adds only what's new.",
    },
  },
  front: {
    birthdayAge: "{{born}} · {{age}}",
  },
  routine: {
    nothingRecorded: "Nothing recorded yet.",
  },
  labResults: {
    none: "No lab results from the past 12 months.",
  },
  providers: {
    none: "No contacts yet.",
  },
  contacts: {
    none: "No contacts yet.",
    sections: {
      callFirst: "Call first",
      careTeam: "Care team",
      providers: "Contacts to call",
      pharmacies: "Pharmacies",
    },
  },
  writeIn: {
    date: "Date",
    change: "Change",
    medicine: "Medicine and strength",
    dose: "Dose and when",
    orderedBy: "Who ordered it",
    initials: "Initials",
    time: "Time",
    done: "Done",
    changeKinds: {
      new: "New",
      changed: "Changed",
      stopped: "Stopped",
    },
  },
});

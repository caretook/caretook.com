import { defineNamespace } from "../namespace";

// The printed emergency sheet.
export const emergencySheet = defineNamespace("emergencySheet", {
  header: {
    title: "Emergency information",
    notRecorded: "Not recorded",
    // `date` is the birthday, written out.
    born: "Born {{date}}",
    // `date` is the day printed.
    printed: "Printed {{date}}",
    empty: "Nothing else is recorded yet.",
  },
  sections: {
    basics: "Basics",
    note: "Note for helpers",
    contact: "Address and phones",
    insurance: "Insurance",
    emergency: "Emergency contacts",
    medications: "Current medications",
    allergies: "Allergies",
    conditions: "Conditions",
    careTeam: "Care team",
  },
  insurance: {
    memberId: "Member ID {{id}}",
    group: "Group {{number}}",
  },
  emergency: {
    primary: "Primary contact",
  },
});

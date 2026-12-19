import { defineNamespace } from "../namespace";

// Profiles' shared wording and the emergency sheet.
export const profile = defineNamespace("profile", {
  age_one: "Age {{count}}",
  age_other: "Age {{count}}",
  basics: {
    codeStatus: "Code status",
    bloodType: "Blood type",
    primaryLanguage: "Primary language",
    pronouns: "Pronouns",
  },
  // A blood type as a screen reader says it.
  bloodType: { positive: "{{type}} positive", negative: "{{type}} negative" },
  conditions: {
    none: "No known conditions",
    notRecorded: "Conditions not recorded",
    since: "since {{date}}",
    span: "{{start}} to {{end}}",
    until: "until {{date}}",
    // In a summary's parentheses.
    resolved: "resolved",
    summary: "{{name}} ({{details}})",
  },
  viewerDetails: "More details are visible to caretakers.",
  needsConnection: "Needs a connection to edit.",
  print: { title: "Emergency sheet", back: "Profile" },
  routine: {
    title: "Daily routine",
    // Shown to writers while no field is filled in.
    empty: "No routine yet. Add how they eat, get around and sleep, and what they like and dislike.",
    routineMeals: "Meals",
    routineMobility: "Mobility",
    routineSleep: "Sleep",
    likes: "Likes",
    dislikes: "Dislikes",
  },
});

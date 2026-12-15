import { defineNamespace } from "../namespace";

// What importing providers says.
export const importText = defineNamespace("importText", {
  action: "Import from another group",
  title: "Import providers",
  fromGroup: "From {{group}}",
  alreadyHere: "Already here",
  notesStayIn: "Provider notes stay in {{group}}.",
  button: "Import {{number}}",
  // What `imported` lists.
  providers_one: "{{count}} provider",
  providers_other: "{{count}} providers",
  practices_one: "{{count}} practice",
  practices_other: "{{count}} practices",
  // Counted by everything in the list.
  imported_one: "Imported {{items}}.",
  imported_other: "Imported {{items}}.",
  skipped_one: "{{count}} was already here.",
  skipped_other: "{{count}} were already here.",
  nothing: "Nothing imported.",
  nothingSkipped_one: "Nothing imported: {{count}} was already here.",
  nothingSkipped_other: "Nothing imported: {{count}} were already here.",
  copy: {
    action: "Copy to another group",
    title: "Copy {{name}}",
    button: "Copy",
    done: "Copied to {{group}}.",
    alreadyIn: "Already in {{group}}. Nothing was copied.",
  },
});

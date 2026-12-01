import { defineNamespace } from "../namespace";

// What med times say (medicationPass, intervalText): apart from medicationText, which loads with the screens that show doses.
export const passText = defineNamespace("passText", {
  removed: "Removed med time",
  due_one: "every hour, from the due time",
  due_other: "every {{count}} hours, from the due time",
  given_one: "every hour, from when given",
  given_other: "every {{count}} hours, from when given",
});

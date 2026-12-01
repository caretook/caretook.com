import { defineNamespace } from "../namespace";

// The entry wording the /app layout loads. Keep it small: it is in the app budget group.
export const entryShell = defineNamespace("entryShell", {
  titleField: {
    title: "Title",
    add: "Add a title",
    enterToSave: "Enter a title to save",
  },
  removedCondition: "Removed condition",
  removedChange: "{{name}} changed",
});

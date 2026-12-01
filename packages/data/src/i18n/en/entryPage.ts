import { defineNamespace } from "../namespace";

// An entry's page and visit prep.
export const entryPage = defineNamespace("entryPage", {
  // An event being added, whose writer can't make it repeat any more.
  repeatLost: {
    text: "You can’t make events repeat any more, so this one won’t.",
    ok: "OK",
  },
});

import { defineNamespace } from "../namespace";

// An entry's page and visit prep.
export const entryPage = defineNamespace("entryPage", {
  // An event being added, whose writer can't make it repeat any more.
  repeatLost: {
    text: "You can’t make events repeat any more, so this one won’t.",
    ok: "OK",
  },
  // An event being added with providers, whose writer can't link them.
  providersLost: {
    text: "You can’t link providers to events, so this one won’t have any.",
    ok: "OK",
  },
});
